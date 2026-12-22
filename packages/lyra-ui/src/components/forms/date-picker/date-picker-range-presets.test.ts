import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import '../../lr-date-picker.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { settlePointer } from '../../../../test/wtr-mouse.js';

const requiredItem = <T>(items: ArrayLike<T>, index: number, description: string): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`Missing ${description} at index ${index}.`);
  return item;
};

expectLocaleFallback('fa-IR', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

expectLocaleFallback('fr', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

expectLocaleFallback('fr-FR', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

expectLocaleFallback('not-a-locale', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

describe("date-picker coverage gaps", () => {
  it("clears the value when valueAsDate is set to null or an invalid Date", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    el.valueAsDate = null;
    expect(el.value).to.equal("");

    el.value = "2026-07-15";
    el.valueAsDate = new Date(NaN);
    expect(el.value).to.equal("");
  });

  it("treats a throwing isDateDisabled predicate as advisory, not fatal", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    el.isDateDisabled = () => {
      throw new Error("boom");
    };
    await el.updateComplete;
    const day = el.shadowRoot!.querySelector(
      '[data-date="2026-07-20"]'
    ) as HTMLButtonElement;
    expect(day.disabled).to.be.false;
    setTimeout(() => day.click());
    await oneEvent(el, "change");
    expect(el.value).to.equal("2026-07-20");
  });

  it("focus() moves DOM focus to the roving day cell", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    el.focus();
    const day = el.shadowRoot!.querySelector(
      '[data-date="2026-07-15"]'
    ) as HTMLButtonElement;
    expect(el.shadowRoot!.activeElement === day).to.be.true;
  });

  it("focus() moves DOM focus to the roving selection-view item when not showing days", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15" view="months"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    el.focus();
    const item = el.shadowRoot!.querySelector(
      '[part~="view-item"][tabindex="0"]'
    ) as HTMLButtonElement;
    expect(el.shadowRoot!.activeElement === item).to.be.true;
  });

  it("blur() forwards to the roving day cell, since the host itself never took focus", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    el.focus();
    const day = el.shadowRoot!.querySelector(
      '[data-date="2026-07-15"]'
    ) as HTMLButtonElement;
    expect(el.shadowRoot!.activeElement === day).to.be.true;
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it("click() forwards to and activates the roving day cell", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    let clicks = 0;
    const day = el.shadowRoot!.querySelector(
      '[data-date="2026-07-15"]'
    ) as HTMLButtonElement;
    day.addEventListener("click", () => clicks++);
    el.click();
    expect(clicks).to.equal(1);
  });

  const viewItems = (el: LyraDatePicker): HTMLButtonElement[] =>
    Array.from(
      el.shadowRoot!.querySelectorAll('[part~="view-item"]')
    ) as HTMLButtonElement[];

  const activeViewItemIndex = (el: LyraDatePicker): number =>
    viewItems(el).findIndex((item) => item.tabIndex === 0);

  const focusedViewItemIndex = (el: LyraDatePicker): number =>
    viewItems(el).indexOf(el.shadowRoot!.activeElement as HTMLButtonElement);

  const dispatchViewGridKey = (
    el: LyraDatePicker,
    key: string
  ): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    viewItems(el)[activeViewItemIndex(el)]!.dispatchEvent(event);
    return event;
  };

  it("gives every selection view one roving tab stop on its selected period", async () => {
    for (const view of ["months", "years", "decades"] as const) {
      const el = (await fixture(html`
        <lr-date-picker view=${view} value="2026-06-15"></lr-date-picker>
      `)) as LyraDatePicker;
      await el.updateComplete;

      const items = viewItems(el);
      const selectedIndex = items.findIndex((item) =>
        item.getAttribute("part")!.includes("view-item-selected")
      );
      expect(selectedIndex, view).to.be.greaterThan(-1);
      expect(items.filter((item) => item.tabIndex === 0).length, view).to.equal(
        1
      );
      expect(items[selectedIndex]!.tabIndex, view).to.equal(0);
      expect(
        items.every(
          (item, index) => index === selectedIndex || item.tabIndex === -1
        ),
        view
      ).to.equal(true);
      await expect(el).shadowDom.to.be.accessible();
    }
  });

  it("names each selection grid from its localized title", async () => {
    for (const view of ["months", "years", "decades"] as const) {
      const el = (await fixture(html`
        <lr-date-picker view=${view} value="2026-06-15"></lr-date-picker>
      `)) as LyraDatePicker;
      await el.updateComplete;

      const title = el.shadowRoot!.querySelector(
        '[part="title"]'
      ) as HTMLButtonElement;
      const grid = el.shadowRoot!.querySelector(
        '[part="view-grid"]'
      ) as HTMLElement;
      expect(grid.getAttribute("aria-label"), view).to.equal(
        title.textContent!.trim()
      );
    }
  });

  it("keeps a selection grid named when a header slot replaces its navigation title", async () => {
    const el = (await fixture(html`
      <lr-date-picker view="months" value="2026-06-15">
        <span slot="header">Custom calendar header</span>
      </lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;

    const grid = el.shadowRoot!.querySelector(
      '[part="view-grid"]'
    ) as HTMLElement;
    expect(grid.getAttribute("aria-label")).to.equal("2026");
    expect(grid.hasAttribute("aria-labelledby")).to.equal(false);
  });

  it("restores focus into each selection grid when the title advances the view", async () => {
    const el = (await fixture(html`
      <lr-date-picker value="2026-06-15"></lr-date-picker>
    `)) as LyraDatePicker;

    for (const [view, expectedStart] of [
      ["months", "2026-06-01"],
      ["years", "2026-01-01"],
      ["decades", "2020-01-01"],
    ] as const) {
      await el.updateComplete;
      const title = el.shadowRoot!.querySelector(
        '[part="title"]'
      ) as HTMLButtonElement;
      title.focus();
      title.click();
      await el.updateComplete;

      const active = viewItems(el)[activeViewItemIndex(el)]!;
      expect(el.view).to.equal(view);
      expect(active.getAttribute("data-view-start")).to.equal(expectedStart);
      expect(focusedViewItemIndex(el)).to.equal(activeViewItemIndex(el));
    }
  });

  it("moves selection-view focus by its visual 4-column grid and mirrors horizontal keys in RTL", async () => {
    const el = (await fixture(html`
      <lr-date-picker view="months" value="2026-06-15"></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;
    viewItems(el)[activeViewItemIndex(el)]!.focus();

    const right = dispatchViewGridKey(el, "ArrowRight");
    await el.updateComplete;
    expect(right.defaultPrevented).to.equal(true);
    expect(activeViewItemIndex(el)).to.equal(6);
    expect(focusedViewItemIndex(el)).to.equal(6);

    dispatchViewGridKey(el, "ArrowLeft");
    await el.updateComplete;
    expect(activeViewItemIndex(el)).to.equal(5);
    expect(focusedViewItemIndex(el)).to.equal(5);

    dispatchViewGridKey(el, "ArrowUp");
    await el.updateComplete;
    expect(activeViewItemIndex(el)).to.equal(1);
    expect(focusedViewItemIndex(el)).to.equal(1);

    dispatchViewGridKey(el, "ArrowDown");
    await el.updateComplete;
    expect(activeViewItemIndex(el)).to.equal(5);
    expect(focusedViewItemIndex(el)).to.equal(5);

    dispatchViewGridKey(el, "Home");
    await el.updateComplete;
    expect(activeViewItemIndex(el)).to.equal(0);

    dispatchViewGridKey(el, "End");
    await el.updateComplete;
    expect(activeViewItemIndex(el)).to.equal(11);

    const unrelated = dispatchViewGridKey(el, "Tab");
    await el.updateComplete;
    expect(unrelated.defaultPrevented).to.equal(false);
    expect(activeViewItemIndex(el)).to.equal(11);

    const rtl = (await fixture(html`
      <lr-date-picker
        dir="rtl"
        view="months"
        value="2026-06-15"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await rtl.updateComplete;
    viewItems(rtl)[activeViewItemIndex(rtl)]!.focus();
    dispatchViewGridKey(rtl, "ArrowLeft");
    await rtl.updateComplete;
    expect(activeViewItemIndex(rtl)).to.equal(6);
    expect(focusedViewItemIndex(rtl)).to.equal(6);
  });

  it("uses period-sized horizontal movement in year and decade selection views", async () => {
    for (const [view, expectedStart] of [
      ["years", "2027-01-01"],
      ["decades", "2030-01-01"],
    ] as const) {
      const el = (await fixture(html`
        <lr-date-picker view=${view} value="2026-06-15"></lr-date-picker>
      `)) as LyraDatePicker;
      await el.updateComplete;
      viewItems(el)[activeViewItemIndex(el)]!.focus();

      const right = dispatchViewGridKey(el, "ArrowRight");
      await el.updateComplete;
      const active = viewItems(el)[activeViewItemIndex(el)]!;
      expect(right.defaultPrevented, view).to.equal(true);
      expect(active.getAttribute("data-view-start"), view).to.equal(
        expectedStart
      );
      expect(focusedViewItemIndex(el), view).to.equal(activeViewItemIndex(el));
    }
  });

  it("keeps view-grid roving focus out of disabled periods and moves it across a page boundary", async () => {
    const constrained = (await fixture(html`
      <lr-date-picker
        view="months"
        value="2026-03-15"
        min="2026-03-01"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await constrained.updateComplete;
    expect(activeViewItemIndex(constrained)).to.equal(2);
    viewItems(constrained)[2]!.focus();
    const home = dispatchViewGridKey(constrained, "Home");
    await constrained.updateComplete;
    expect(home.defaultPrevented).to.equal(true);
    expect(activeViewItemIndex(constrained)).to.equal(2);
    expect(focusedViewItemIndex(constrained)).to.equal(2);

    const boundary = (await fixture(html`
      <lr-date-picker view="months" value="2026-12-15"></lr-date-picker>
    `)) as LyraDatePicker;
    await boundary.updateComplete;
    viewItems(boundary)[activeViewItemIndex(boundary)]!.focus();
    dispatchViewGridKey(boundary, "ArrowRight");
    await boundary.updateComplete;
    const active = viewItems(boundary)[activeViewItemIndex(boundary)]!;
    expect(active.getAttribute("data-view-start")).to.equal("2027-01-01");
    expect(focusedViewItemIndex(boundary)).to.equal(
      activeViewItemIndex(boundary)
    );
  });

  it("clamps an entirely out-of-range initial selection page to an enabled period", async () => {
    const year = new Date().getFullYear() + 5;
    const el = (await fixture(html`
      <lr-date-picker view="months" min=${`${year}-01-01`}></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;

    const active = viewItems(el)[activeViewItemIndex(el)]!;
    expect(active.getAttribute("data-view-start")).to.equal(`${year}-01-01`);
    expect(active.disabled).to.equal(false);
  });

  it("re-homes focus onto an enabled page when a live bound disables every current period", async () => {
    const year = new Date().getFullYear() - 5;
    const el = (await fixture(
      html`<lr-date-picker view="months"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    viewItems(el)[activeViewItemIndex(el)]!.focus();
    await el.updateComplete;

    el.max = `${year}-12-31`;
    await el.updateComplete;
    const active = viewItems(el)[activeViewItemIndex(el)]!;
    expect(active.getAttribute("data-view-start")).to.equal(`${year}-12-01`);
    expect(active.disabled).to.equal(false);
    expect(focusedViewItemIndex(el)).to.equal(activeViewItemIndex(el));
  });

  it("re-homes focused selection-view DOM focus when a live bound disables its period", async () => {
    const el = (await fixture(html`
      <lr-date-picker view="months" value="2026-06-15"></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;
    viewItems(el)[activeViewItemIndex(el)]!.focus();
    await el.updateComplete;

    el.max = "2026-05-31";
    await el.updateComplete;
    expect(activeViewItemIndex(el)).to.equal(4);
    expect(focusedViewItemIndex(el)).to.equal(4);
  });

  it("activates selection-view roving targets with Enter and Space, restoring focus in the destination view", async () => {
    const months = (await fixture(html`
      <lr-date-picker view="months" value="2026-06-15"></lr-date-picker>
    `)) as LyraDatePicker;
    await months.updateComplete;
    viewItems(months)[activeViewItemIndex(months)]!.focus();
    const enter = dispatchViewGridKey(months, "Enter");
    await months.updateComplete;
    expect(enter.defaultPrevented).to.equal(true);
    expect(months.view).to.equal("days");
    const day = months.shadowRoot!.querySelector(
      '[part~="day"][tabindex="0"]'
    ) as HTMLButtonElement | null;
    expect(day !== null).to.equal(true);
    expect(months.shadowRoot!.activeElement === day).to.equal(true);

    const years = (await fixture(html`
      <lr-date-picker data-lr-theme-scope
        view="years"
        value="2026-06-15"
        style="--lr-transition-fast: 0s"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await years.updateComplete;
    viewItems(years)[activeViewItemIndex(years)]!.focus();
    const space = dispatchViewGridKey(years, " ");
    await years.updateComplete;
    expect(space.defaultPrevented).to.equal(true);
    expect(years.view).to.equal("months");
    expect(focusedViewItemIndex(years)).to.equal(activeViewItemIndex(years));
    // The destination view's roving-target/selected items repaint through the same eased
    // background-color transition as hover/press; even zeroed, a transition still renders one
    // interpolated (partial-contrast) frame in the same tick, which is exactly what a synchronous
    // axe color-contrast check right after updateComplete can catch. Settle two frames first so
    // the accessibility snapshot reads the real, final theme colours.
    await settlePointer();
    await expect(years).shadowDom.to.be.accessible();
  });

  it("falls back to the current view month instead of throwing when every day is disabled and there is no focus or selection yet", async () => {
    const el = (await fixture(html`
      <lr-date-picker
        disabled-days-of-week="sun,mon,tue,wed,thu,fri,sat"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    expect(() =>
      grid.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
      )
    ).to.not.throw();
    expect(el.focusedDate).to.equal("");
  });

  it("previews the pending range while hovering a day after picking the first endpoint, in either direction", async () => {
    const el = (await fixture(
      html`<lr-date-picker mode="range"></lr-date-picker>`
    )) as LyraDatePicker;
    el.goToDate("2026-07-01");
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-10"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;

    // Hovering after the picked endpoint.
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-15"]'
      ) as HTMLButtonElement
    ).dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
    await el.updateComplete;
    let preview = Array.from(
      el.shadowRoot!.querySelectorAll('[part~="day-range-preview"]')
    ).map((node) => (node as HTMLElement).getAttribute("data-date"));
    expect(preview).to.deep.equal([
      "2026-07-11",
      "2026-07-12",
      "2026-07-13",
      "2026-07-14",
      "2026-07-15",
    ]);

    // Hovering before the picked endpoint.
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-05"]'
      ) as HTMLButtonElement
    ).dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
    await el.updateComplete;
    preview = Array.from(
      el.shadowRoot!.querySelectorAll('[part~="day-range-preview"]')
    ).map((node) => (node as HTMLElement).getAttribute("data-date"));
    expect(preview).to.deep.equal([
      "2026-07-05",
      "2026-07-06",
      "2026-07-07",
      "2026-07-08",
      "2026-07-09",
    ]);
  });

  it("falls back to the plain day number when dayContent throws", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    el.dayContent = () => {
      throw new Error("boom");
    };
    await el.updateComplete;
    const day = el.shadowRoot!.querySelector(
      '[data-date="2026-07-20"]'
    ) as HTMLButtonElement;
    expect(day.textContent!.trim()).to.equal("20");
  });

  it("disables every selection-view item while the picker itself is disabled", async () => {
    const el = (await fixture(
      html`<lr-date-picker
        value="2026-06-15"
        view="months"
        disabled
      ></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    const items = Array.from(
      el.shadowRoot!.querySelectorAll('[part~="view-item"]')
    ) as HTMLButtonElement[];
    expect(items.length).to.be.greaterThan(0);
    for (const item of items) {
      expect(item.disabled).to.be.true;
      expect(item.getAttribute("part")).to.include("view-item-disabled");
    }
    items[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await el.updateComplete;
    expect(el.view).to.equal("months");
  });

  it("disables only the out-of-range months in the month-selection view when min applies", async () => {
    const el = (await fixture(
      html`<lr-date-picker
        value="2026-06-15"
        min="2026-03-01"
      ></lr-date-picker>`
    )) as LyraDatePicker;
    el.view = "months";
    await el.updateComplete;
    const items = Array.from(
      el.shadowRoot!.querySelectorAll('[part~="view-item"]')
    ) as HTMLButtonElement[];
    expect(requiredItem(items, 0, 'January').disabled, "January is entirely before the March minimum").to
      .be.true; // January
    expect(requiredItem(items, 5, 'June').disabled, "June is on/after the March minimum").to.be.false; // June
  });

  it("disables selection periods that contain no selectable day under past-date constraints", async () => {
    const el = (await fixture(html`
      <lr-date-picker
        view="months"
        value="2026-07-15"
        today="2026-07-15"
        disable-past
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;

    const items = viewItems(el);
    expect(
      items[5]!.disabled,
      "June contains only dates before the configured today"
    ).to.equal(true);
    expect(
      items[6]!.disabled,
      "July still contains selectable dates on and after today"
    ).to.equal(false);

    (el as unknown as { pickViewItem(date: Date): void }).pickViewItem(
      new Date(2026, 5, 1)
    );
    await el.updateComplete;
    expect(
      el.view,
      "an unavailable period remains unavailable to programmatic activation"
    ).to.equal("months");
  });

  it("refreshes selection-period availability after live constraints change", async () => {
    const el = (await fixture(html`
      <lr-date-picker
        view="months"
        value="2026-07-15"
        today="2026-07-15"
        disable-future
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;
    expect(
      viewItems(el)[6]!.disabled,
      "July initially contains dates through the configured today"
    ).to.equal(false);

    el.today = "2026-06-30";
    await el.updateComplete;
    expect(
      viewItems(el)[6]!.disabled,
      "July becomes unavailable after the live today change"
    ).to.equal(true);
  });

  it("clamps an all-unavailable selection page to a page with an enabled period", async () => {
    const el = (await fixture(
      html`<lr-date-picker view="months"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    (el as unknown as { viewDate: Date }).viewDate = new Date(2026, 0, 1);
    el.isDateDisabled = (date) => date.getFullYear() === 2026;
    await el.updateComplete;

    const first = viewItems(el)[0]!;
    expect(first.getAttribute("data-view-start")).to.equal("2027-01-01");
    expect(first.disabled).to.equal(false);
  });

  it("uses disabled date lists and predicates for selection-period availability", async () => {
    const el = (await fixture(html`
      <lr-date-picker view="months" value="2026-07-15"></lr-date-picker>
    `)) as LyraDatePicker;
    el.disabledDates = Array.from(
      { length: 31 },
      (_, index) => new Date(2026, 6, index + 1)
    );
    el.isDateDisabled = (date) => date.getMonth() === 7;
    await el.updateComplete;

    const items = viewItems(el);
    expect(
      items[6]!.disabled,
      "every July date comes from disabledDates"
    ).to.equal(true);
    expect(
      items[7]!.disabled,
      "the predicate makes every August date unavailable"
    ).to.equal(true);
    expect(items[8]!.disabled, "September remains selectable").to.equal(false);
  });

  it("uses a pending range constraint for selection-view focus and keyboard navigation", async () => {
    const el = (await fixture(html`
      <lr-date-picker
        mode="range"
        view="months"
        value="2026-07-10"
        min-range="3"
        max-range="5"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;

    const items = viewItems(el);
    expect(
      items[5]!.disabled,
      "June falls outside the pending range limit"
    ).to.equal(true);
    expect(
      items[6]!.disabled,
      "July still contains valid second endpoints"
    ).to.equal(false);
    expect(
      items[7]!.disabled,
      "August falls outside the pending range limit"
    ).to.equal(true);
    expect(activeViewItemIndex(el)).to.equal(6);

    viewItems(el)[6]!.focus();
    const next = dispatchViewGridKey(el, "ArrowRight");
    await el.updateComplete;
    expect(next.defaultPrevented).to.equal(true);
    expect(
      activeViewItemIndex(el),
      "keyboard navigation does not enter an unavailable month"
    ).to.equal(6);
    expect(focusedViewItemIndex(el)).to.equal(6);
  });

  it("marks every selection period unavailable when every weekday is disabled", async () => {
    const el = (await fixture(html`
      <lr-date-picker
        view="months"
        value="2026-07-15"
        disabled-days-of-week="sun,mon,tue,wed,thu,fri,sat"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;

    expect(viewItems(el).every((item) => item.disabled)).to.equal(true);
  });

  it("drills into the day grid after picking a month from the month-selection view", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-06-15"></lr-date-picker>`
    )) as LyraDatePicker;
    el.view = "months";
    await el.updateComplete;
    const items = el.shadowRoot!.querySelectorAll('[part~="view-item"]');
    (items[8] as HTMLButtonElement).click(); // September
    await el.updateComplete;
    expect(el.view).to.equal("days");
    const title = el
      .shadowRoot!.querySelector('[part="title"]')!
      .textContent!.trim()
      .toLowerCase();
    expect(title).to.contain("september");
  });

  it("drills from decades through years and months down to the day grid", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-06-15"></lr-date-picker>`
    )) as LyraDatePicker;
    el.view = "decades";
    await el.updateComplete;

    let items = el.shadowRoot!.querySelectorAll('[part~="view-item"]');
    (items[0] as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.view).to.equal("years");

    items = el.shadowRoot!.querySelectorAll('[part~="view-item"]');
    (items[0] as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.view).to.equal("months");

    items = el.shadowRoot!.querySelectorAll('[part~="view-item"]');
    (items[0] as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.view).to.equal("days");
  });

  it("navigates by year/decade/century with the previous/next buttons in each selection-view granularity", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-06-15"></lr-date-picker>`
    )) as LyraDatePicker;
    const title = () =>
      el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim();

    el.view = "months";
    await el.updateComplete;
    expect(title()).to.equal("2026");
    (
      el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(title()).to.equal("2027");
    (
      el.shadowRoot!.querySelector('[part="previous"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(title()).to.equal("2026");

    el.view = "years";
    await el.updateComplete;
    const yearsBefore = title();
    (
      el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(title()).to.not.equal(yearsBefore);
    (
      el.shadowRoot!.querySelector('[part="previous"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(title()).to.equal(yearsBefore);

    el.view = "decades";
    await el.updateComplete;
    const decadesBefore = title();
    (
      el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(title()).to.not.equal(decadesBefore);
    (
      el.shadowRoot!.querySelector('[part="previous"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(title()).to.equal(decadesBefore);
  });

  it("slides the view to a directly-assigned focusedDate that is not currently visible", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    el.focusedDate = "2026-09-10";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-date="2026-09-10"]')).to.exist;
  });

  it("clear() resets a range-mode value and emits input + change", async () => {
    const el = (await fixture(
      html`<lr-date-picker
        mode="range"
        value="2026-07-05/2026-07-10"
      ></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    setTimeout(() => el.clear());
    await oneEvent(el, "change");
    expect(el.value).to.equal("");
  });

  it("ignores keys other than the roving-navigation set on the calendar grid", async () => {
    const el = (await fixture(
      html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const before = el.focusedDate;
    grid.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", bubbles: true })
    );
    await el.updateComplete;
    expect(el.focusedDate).to.equal(before);
  });

  it("applies custom previous/next labels to the nav buttons in the selection views (months/years/decades), not just the day grid", async () => {
    const el = (await fixture(html`
      <lr-date-picker
        value="2026-06-15"
        view="months"
        previous-label="Prev year"
        next-label="Next year"
      ></lr-date-picker>
    `)) as LyraDatePicker;
    await el.updateComplete;
    expect(
      (
        el.shadowRoot!.querySelector('[part="previous"]') as HTMLButtonElement
      ).getAttribute("aria-label")
    ).to.equal("Prev year");
    expect(
      (
        el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement
      ).getAttribute("aria-label")
    ).to.equal("Next year");
  });
});

// Follow-up defects in the 11.0.0 presets feature, both reported from a real dashboard filter.
describe('range preset identity and open bounds', () => {
  async function pickerWith(
    presets: unknown[],
    attrs: Record<string, string> = {},
  ): Promise<LyraDatePicker> {
    const el = (await fixture(
      html`<lr-date-picker mode="range"></lr-date-picker>`,
    )) as LyraDatePicker;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    el.presets = presets as never;
    await el.updateComplete;
    return el;
  }

  const buttons = (el: LyraDatePicker): HTMLButtonElement[] =>
    Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="preset-button"]'));

  it('projects preset fields once from own data descriptors, skips unsafe siblings, and retains only source identity', async () => {
    const target = {
      label: 'Safe range',
      start: '2026-08-13',
      end: '2026-08-19',
    };
    const descriptorReads: PropertyKey[] = [];
    const expectedFields = ['end', 'endTime', 'label', 'openBounds', 'resolve', 'start', 'startTime'];
    const source = new Proxy(target, {
      get(): never {
        throw new Error('the source preset must not be read after projection');
      },
      getOwnPropertyDescriptor(value, key): PropertyDescriptor | undefined {
        descriptorReads.push(key);
        return Reflect.getOwnPropertyDescriptor(value, key);
      },
    });
    const unsafe = Object.defineProperty({}, 'label', {
      enumerable: true,
      get(): never {
        throw new Error('unsafe preset accessor');
      },
    });
    const el = await pickerWith([
      unsafe,
      source,
    ]);

    expect(buttons(el).map((button) => button.textContent?.trim())).to.deep.equal([
      'Safe range',
    ]);
    expect([...descriptorReads].sort(), 'exactly one descriptor read per supported key').to.deep.equal(expectedFields);

    target.label = 'Mutated after assignment';
    el.today = '2026-08-15';
    await el.updateComplete;
    expect(buttons(el)[0]!.textContent?.trim()).to.equal('Safe range');

    buttons(el)[0]!.click();
    await el.updateComplete;
    expect(el.appliedPreset).to.equal(source);
    expect([...descriptorReads].sort(), 'rerender and selection use the projected fields').to.deep.equal(expectedFields);
  });

  it('projects only returned date and time bounds for each relative preset activation', async () => {
    const reads: PropertyKey[] = [];
    let calls = 0;
    const relative = {
      label: 'Morning',
      resolve() {
        calls++;
        return new Proxy({ start: '2026-08-13', end: '2026-08-14', startTime: '08:00', endTime: '09:30' }, {
          get(): never { throw new Error('resolved bounds must be projected from descriptors'); },
          getOwnPropertyDescriptor(value, key) {
            reads.push(key);
            return Reflect.getOwnPropertyDescriptor(value, key);
          },
        });
      },
    };
    const el = await pickerWith([relative], { 'with-time': '' });
    expect(calls).to.equal(0);
    for (let activation = 1; activation <= 2; activation++) {
      reads.length = 0;
      buttons(el)[0]!.click();
      await el.updateComplete;
      expect(calls).to.equal(activation);
      expect(reads.sort()).to.deep.equal(['end', 'endTime', 'start', 'startTime']);
      expect(el.appliedPreset === relative).to.equal(true);
      expect([el.value, el.startTime, el.endTime]).to.deep.equal(['2026-08-13/2026-08-14', '08:00', '09:30']);
    }
  });

  it('omits a revoked preset proxy while retaining a later valid preset and its source identity', async () => {
    const { proxy: revoked, revoke } = Proxy.revocable(
      { label: 'Revoked preset', start: '2026-08-13', end: '2026-08-19' },
      {},
    );
    revoke();
    const source = { label: 'Safe preset', start: '2026-08-13', end: '2026-08-19' };

    const el = await pickerWith([revoked, source]);

    expect(buttons(el).map((button) => button.textContent?.trim())).to.deep.equal([
      'Safe preset',
    ]);
    buttons(el)[0]!.click();
    await el.updateComplete;
    expect(el.appliedPreset).to.equal(source);
  });

  it('admits a live preset-array proxy through bounded descriptors and retains its later valid source', async () => {
    const values: unknown[] = [];
    Object.defineProperty(values, '0', {
      configurable: true,
      enumerable: true,
      get(): never {
        throw new Error('unsafe preset entry');
      },
    });
    const source = { label: 'Safe proxy preset', start: '2026-08-13', end: '2026-08-19' };
    values[1] = source;
    const liveProxy = new Proxy(values, {
      get(): never {
        throw new Error('preset projection must not iterate a live array proxy');
      },
    });

    const el = await pickerWith(liveProxy as unknown as unknown[]);

    expect(buttons(el).map((button) => button.textContent?.trim())).to.deep.equal([
      'Safe proxy preset',
    ]);
    buttons(el)[0]!.click();
    await el.updateComplete;
    expect(el.appliedPreset).to.equal(source);
  });

  // "Last 7 days" has to stay RELATIVE across a reload, so a consumer must persist which preset was
  // applied, not the pair it froze to. Re-deriving it by string-matching the value is exactly the
  // mapping table the feature set out to delete, and it is ambiguous besides: Today and This month
  // coincide on the 1st, and a manual selection can equal a preset's pair by construction.
  it('reports which preset produced the value', async () => {
    const el = await pickerWith([
      { label: 'Last 7 days', start: '2026-08-13', end: '2026-08-19' },
    ]);
    let seen: unknown = 'unset';
    el.addEventListener('change', () => {
      seen = (el as unknown as { appliedPreset?: { label: string } }).appliedPreset;
    });

    buttons(el)[0]!.click();
    await el.updateComplete;

    expect((seen as { label?: string })?.label).to.equal('Last 7 days');
  });

  it('reports no preset for a manual selection', async () => {
    const el = await pickerWith([
      { label: 'Last 7 days', start: '2026-08-13', end: '2026-08-19' },
    ]);
    buttons(el)[0]!.click();
    await el.updateComplete;

    const day = el.shadowRoot!.querySelector<HTMLElement>('[part~="day"]:not(:disabled)')!;
    day.click();
    await el.updateComplete;

    expect(
      (el as unknown as { appliedPreset?: unknown }).appliedPreset,
      'a hand-picked range did not come from a preset',
    ).to.equal(undefined);
  });

  // The changelog and the `presets` doc comment both advertised "All time", but both bounds were
  // required and applyPreset bailed on an unparseable one -- so that button rendered and did nothing.
  it('resolves an omitted start/end against min/max, making "All time" expressible', async () => {
    const el = await pickerWith(
      [{ label: 'All time' }],
      { min: '2020-01-01', max: '2030-12-31' },
    );

    buttons(el)[0]!.click();
    await el.updateComplete;

    expect(el.value).to.equal('2020-01-01/2030-12-31');
  });

  it('disables an unbounded preset rather than rendering a button that does nothing', async () => {
    const el = await pickerWith([{ label: 'All time' }]);

    expect(
      buttons(el)[0]!.disabled,
      'with no min/max there is nothing to resolve an open bound to',
    ).to.be.true;
  });

  it('echoes a caller-supplied id on appliedPreset, unread by the component itself', async () => {
    const source = { label: 'Last 7 days', start: '2026-08-13', end: '2026-08-19', id: 'last-7-days' };
    const el = await pickerWith([source]);

    buttons(el)[0]!.click();
    await el.updateComplete;

    expect(el.appliedPreset).to.equal(source);
    expect(el.appliedPreset?.id).to.equal('last-7-days');
  });
});
