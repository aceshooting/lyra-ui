import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-date-picker.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

const requiredItem = <T>(items: ArrayLike<T>, index: number, description: string): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`Missing ${description} at index ${index}.`);
  return item;
};

expectLocaleFallback('fa-IR', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

expectLocaleFallback('fr', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

expectLocaleFallback('fr-FR', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

expectLocaleFallback('not-a-locale', ['datePickerTitleDescription', 'nextMonth', 'previousMonth']);

const pad = (n: number) => String(n).padStart(2, "0");

const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dispatchGridKey(el: LyraDatePicker, key: string): void {
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  grid.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

async function settle(): Promise<void> {
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );
}

it("lets a consumer retint day and selection-view states independently", async () => {
  const el = (await fixture(html`
    <lr-date-picker
      value="2026-07-15"
      style="--lr-date-picker-day-hover-bg: rgb(1, 2, 3); --lr-date-picker-selected-bg: rgb(4, 5, 6); --lr-date-picker-selected-color: rgb(7, 8, 9); --lr-date-picker-view-selected-bg: rgb(10, 11, 12); --lr-date-picker-view-selected-color: rgb(13, 14, 15)"
    ></lr-date-picker>
  `)) as LyraDatePicker;
  const selected = el.shadowRoot!.querySelector(
    '[part~="day-selected"]'
  ) as HTMLElement;
  expect(getComputedStyle(selected).backgroundColor).to.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(selected).color).to.equal("rgb(7, 8, 9)");

  const day = el.shadowRoot!.querySelector(
    '[part~="day"]:not([part~="day-selected"]):not([part~="day-outside"])'
  ) as HTMLElement;
  try {
    await hoverUntilMatched(day, "day cell never reported :hover");
    await waitUntil(
      () => getComputedStyle(day).backgroundColor === "rgb(1, 2, 3)",
      "day cell background never eased to the configured colour"
    );
  } finally {
    await resetMouse();
  }

  el.view = "months";
  await el.updateComplete;
  const selectedView = el.shadowRoot!.querySelector(
    '[part~="view-item-selected"]'
  ) as HTMLElement;
  expect(getComputedStyle(selectedView).backgroundColor).to.equal(
    "rgb(10, 11, 12)"
  );
  expect(getComputedStyle(selectedView).color).to.equal("rgb(13, 14, 15)");
});

for (const [name, style] of [
  ["canonical --lr-date-picker-cell-size", "--lr-date-picker-cell-size: 44px"],
  ["deprecated --lr-cell-size alias", "--lr-cell-size: 44px"],
  ["canonical property over the alias", "--lr-date-picker-cell-size: 44px; --lr-cell-size: 30px"],
] as const) {
  it(`checks geometry reach for ${name}`, async () => {
    const el = (await fixture(html`
      <lr-date-picker value="2026-07-15" style=${style}></lr-date-picker>
    `)) as LyraDatePicker;
    const day = el.shadowRoot!.querySelector('[part~="day"]') as HTMLElement;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;

    expect(getComputedStyle(day).inlineSize === "44px").to.equal(!name.startsWith('deprecated'));
    expect(getComputedStyle(day).blockSize === "44px").to.equal(!name.startsWith('deprecated'));
    expect(getComputedStyle(grid).gridTemplateColumns.split(" ").length).to.equal(
      7
    );
    expect(
      getComputedStyle(grid)
        .gridTemplateColumns.split(" ")
        .every((track) => track === "44px")
    ).to.equal(!name.startsWith('deprecated'));
  });
}

it("selects a day and emits change with an ISO value", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  const day = el.shadowRoot!.querySelector(
    '[data-date="2026-07-20"]'
  ) as HTMLButtonElement;
  setTimeout(() => day.click());
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-20");
  expect(el.valueAsDate?.getDate()).to.equal(20);
});

it("marks the selected day", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const sel = el.shadowRoot!.querySelector(
    '[part~="day-selected"]'
  ) as HTMLButtonElement;
  expect(sel.getAttribute("data-date")).to.equal("2026-07-15");
});

it("selects a range across two clicks", async () => {
  const el = (await fixture(
    html`<lr-date-picker mode="range"></lr-date-picker>`
  )) as LyraDatePicker;
  el.goToDate("2026-07-01");
  await el.updateComplete;

  (
    el.shadowRoot!.querySelector(
      '[data-date="2026-07-05"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  setTimeout(() =>
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-10"]'
      ) as HTMLButtonElement
    ).click()
  );
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-05/2026-07-10");
  expect(
    el.shadowRoot!.querySelectorAll('[part~="day-range-inner"]').length
  ).to.equal(4);
});

it("normalizes a hand-picked range when its second endpoint is earlier", async () => {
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
  const changed = oneEvent(el, "change");
  (
    el.shadowRoot!.querySelector(
      '[data-date="2026-07-05"]'
    ) as HTMLButtonElement
  ).click();
  await changed;

  expect(el.value).to.equal("2026-07-05/2026-07-10");
});

it("keeps viewing the month the user navigated to after completing a cross-month range pick", async () => {
  // Regression test: willUpdate() used to unconditionally resync viewDate to
  // selection.from's month on every `value` change, including the component's
  // own commit() -- so completing a range in a later month than the range's
  // start snapped the view straight back to the start month.
  const el = (await fixture(
    html`<lr-date-picker mode="range"></lr-date-picker>`
  )) as LyraDatePicker;
  el.goToDate("2026-07-01");
  await el.updateComplete;

  (
    el.shadowRoot!.querySelector(
      '[data-date="2026-07-25"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  (el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const title = () =>
    el
      .shadowRoot!.querySelector('[part="title"]')!
      .textContent!.trim()
      .toLowerCase();
  expect(title()).to.contain("august");

  setTimeout(() =>
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-08-05"]'
      ) as HTMLButtonElement
    ).click()
  );
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-25/2026-08-05");
  expect(
    title(),
    "the view should stay on the month the user navigated to, not snap back to the range-start month"
  ).to.contain("august");
  expect(
    el.shadowRoot!.querySelector('[data-date="2026-08-05"]'),
    "the day just picked should still be rendered"
  ).to.exist;
});

it("still syncs the view to an externally-assigned value (not just to its own commits)", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-01-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  el.value = "2026-09-10";
  await el.updateComplete;
  const title = el
    .shadowRoot!.querySelector('[part="title"]')!
    .textContent!.trim()
    .toLowerCase();
  expect(title).to.contain("september");
});

it("honors min/max by disabling out-of-range days", async () => {
  const el = (await fixture(
    html`<lr-date-picker
      value="2026-07-15"
      min="2026-07-10"
      max="2026-07-20"
    ></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const before = el.shadowRoot!.querySelector(
    '[data-date="2026-07-05"]'
  ) as HTMLButtonElement;
  const inside = el.shadowRoot!.querySelector(
    '[data-date="2026-07-15"]'
  ) as HTMLButtonElement;
  expect(before.disabled).to.be.true;
  expect(inside.disabled).to.be.false;
});

it("defensively ignores a synthetic click dispatched directly on a disabled day", async () => {
  const el = (await fixture(
    html`<lr-date-picker min="2026-07-10"></lr-date-picker>`
  )) as LyraDatePicker;
  el.goToDate("2026-07-10");
  await el.updateComplete;
  const disabledDay = el.shadowRoot!.querySelector(
    '[data-date="2026-07-05"]'
  ) as HTMLButtonElement;
  let changes = 0;
  el.addEventListener("change", () => changes++);

  disabledDay.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await el.updateComplete;

  expect(disabledDay.disabled).to.equal(true);
  expect(el.value).to.equal("");
  expect(changes).to.equal(0);
});

it("disables days before today when disable-past is set", async () => {
  const el = (await fixture(
    html`<lr-date-picker disable-past></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const today = new Date();

  const todayCell = el.shadowRoot!.querySelector(
    `[data-date="${iso(today)}"]`
  ) as HTMLButtonElement;
  expect(todayCell.disabled, "today itself should remain selectable").to.be
    .false;

  if (today.getDate() > 1) {
    const yesterday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - 1
    );
    const pastCell = el.shadowRoot!.querySelector(
      `[data-date="${iso(yesterday)}"]`
    ) as HTMLButtonElement;
    expect(pastCell.disabled, "a day before today should be disabled").to.be
      .true;
  }
});

it("disables days after today when disable-future is set", async () => {
  const el = (await fixture(
    html`<lr-date-picker disable-future></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const today = new Date();

  const todayCell = el.shadowRoot!.querySelector(
    `[data-date="${iso(today)}"]`
  ) as HTMLButtonElement;
  expect(todayCell.disabled, "today itself should remain selectable").to.be
    .false;

  const lastOfMonth = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0
  ).getDate();
  if (lastOfMonth > today.getDate()) {
    const tomorrow = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 1
    );
    const futureCell = el.shadowRoot!.querySelector(
      `[data-date="${iso(tomorrow)}"]`
    ) as HTMLButtonElement;
    expect(futureCell.disabled, "a day after today should be disabled").to.be
      .true;
  }
});

it("navigates months with the next/previous buttons", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const title = () =>
    el.shadowRoot!.querySelector('[part="title"]')!.textContent!.trim();
  expect(title()).to.contain("2026");
  (el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement).click();
  await el.updateComplete;
  expect(title().toLowerCase()).to.contain("august");
});

it("moves the roving focus into the newly visible month after navigation", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  (el.shadowRoot!.querySelector('[part="next"]') as HTMLButtonElement).click();
  await el.updateComplete;

  const focusable = el.shadowRoot!.querySelectorAll(
    '[part~="day"][tabindex="0"]'
  );
  expect(focusable.length).to.equal(1);
  const focused = requiredItem(focusable, 0, 'focusable day') as HTMLButtonElement;
  expect(focused.dataset['date']).to.equal(
    "2026-08-01"
  );
  expect((focusable[0] as HTMLButtonElement).disabled).to.be.false;
});

it("does not steal DOM focus off the next/previous button when navigating months", async () => {
  // Regression test: willUpdate() used to unconditionally call
  // normalizeFocusedDate() on every update, including one caused purely by
  // nav() moving viewDate -- since the previously-focused/selected anchor is
  // no longer inside the newly-visible month, that armed focusPending and
  // updated() yanked real DOM focus onto a day cell, off whatever the
  // keyboard user was actually operating (the nav button itself).
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  const next = el.shadowRoot!.querySelector(
    '[part="next"]'
  ) as HTMLButtonElement;
  next.focus();
  expect(el.shadowRoot!.activeElement === next).to.be.true;

  next.click();
  await el.updateComplete;

  expect(
    el.shadowRoot!.activeElement === next,
    "DOM focus should stay on the next button, not jump to a day cell"
  ).to.be.true;
  // The roving tabindex should still have re-anchored into the new month.
  const focusable = el.shadowRoot!.querySelectorAll(
    '[part~="day"][tabindex="0"]'
  );
  expect(focusable.length).to.equal(1);
  const focused = requiredItem(focusable, 0, 'focusable day') as HTMLButtonElement;
  expect(focused.dataset['date']).to.equal(
    "2026-08-01"
  );
});

it("clamps runtime month attributes and direct property writes to at most two calendars", async () => {
  const el = (await fixture(
    html`<lr-date-picker months="3"></lr-date-picker>`
  )) as LyraDatePicker;
  expect(el.months).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="month"]')).to.have.length(2);

  el.months = 99 as LyraDatePicker["months"];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="month"]')).to.have.length(2);

  el.months = Number.POSITIVE_INFINITY as LyraDatePicker["months"];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="month"]')).to.have.length(1);
});

it("normalizes invalid mode and weekday-format attributes without throwing", async () => {
  const el = (await fixture(html`
    <lr-date-picker
      mode="bogus"
      weekday-format="bogus"
      locale="not_a_locale"
    ></lr-date-picker>
  `)) as LyraDatePicker;

  expect(el.mode).to.equal("single");
  expect(el.weekdayFormat).to.equal("short");
  expect(el.shadowRoot!.querySelectorAll('[part="weekday"]')).to.have.length(7);
  expect(el.shadowRoot!.querySelectorAll('[part="month"]')).to.have.length(1);
});

it("ignores an invalid Date passed to goToDate instead of poisoning the calendar view", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  const title = el.shadowRoot!.querySelector('[part="title"]')!.textContent;

  el.goToDate(new Date(Number.NaN));
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).to.equal(
    title
  );
  expect(el.shadowRoot!.querySelectorAll('[part="month"]')).to.have.length(1);
});

it("leaves the two-month view alone when ArrowRight moves into a date already visible in the second grid", async () => {
  // Regression test: onGridKey used to always recenter the view as if the
  // focused cell belonged to the first (offset 0) calendar, so crossing into
  // the already-visible second month discarded the first month from view.
  const el = (await fixture(
    html`<lr-date-picker months="2"></lr-date-picker>`
  )) as LyraDatePicker;
  el.goToDate("2026-07-31");
  await el.updateComplete;

  const grids = el.shadowRoot!.querySelectorAll('[part="grid"]');
  requiredItem(grids, 0, 'first month grid').dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;

  const titles = Array.from(
    el.shadowRoot!.querySelectorAll('[part="title"]')
  ).map((t) => t.textContent!.trim().toLowerCase());
  expect(
    titles[0],
    "July should stay visible -- it was never scrolled past"
  ).to.contain("july");
  expect(titles[1]).to.contain("august");

  const focused = el.shadowRoot!.querySelector(
    '[data-date="2026-08-01"]'
  ) as HTMLButtonElement;
  expect(
    focused != null,
    "August 1 was already showing in the second grid"
  ).to.equal(true);
  expect(focused.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === focused).to.be.true;
});

it("slides the two-month view by exactly one month once a keypress moves past the last visible month", async () => {
  const el = (await fixture(
    html`<lr-date-picker months="2"></lr-date-picker>`
  )) as LyraDatePicker;
  el.goToDate("2026-07-31");
  await el.updateComplete;
  const grids = () => el.shadowRoot!.querySelectorAll('[part="grid"]');
  const titles = () =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="title"]')).map((t) =>
      t.textContent!.trim().toLowerCase()
    );

  // PageDown from July 31 lands on Aug 31, already visible in the second grid.
  requiredItem(grids(), 0, 'first month grid').dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
  );
  await el.updateComplete;
  expect(titles()[0]).to.contain("july");
  expect(titles()[1]).to.contain("august");

  // One more day forward crosses past the visible window (Sep 1 isn't shown yet).
  requiredItem(grids(), 1, 'second month grid').dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  expect(
    titles()[0],
    "August should slide into the first grid, not be discarded from view"
  ).to.contain("august");
  expect(titles()[1]).to.contain("september");

  const focused = el.shadowRoot!.querySelector(
    '[data-date="2026-09-01"]'
  ) as HTMLButtonElement;
  expect(focused != null).to.equal(true);
  expect(el.shadowRoot!.activeElement === focused).to.be.true;
});

it("disables every day button and dims the host when the picker itself is disabled", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15" disabled></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  const days = el.shadowRoot!.querySelectorAll(
    '[part~="day"]'
  ) as NodeListOf<HTMLButtonElement>;
  expect(days.length).to.be.greaterThan(0);
  for (const day of days) expect(day.disabled).to.be.true;

  expect(getComputedStyle(el).pointerEvents).to.equal("none");
});

it("keeps a readonly calendar reachable on the selected day while selection stays inert", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15" readonly></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  const days = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="day"]')];
  expect(days.length).to.be.greaterThan(0);
  expect(days.every((day) => !day.disabled), "readonly disables no day").to.be.true;
  expect(
    days.filter((day) => day.tabIndex === 0).map((day) => day.dataset["date"]),
    "one roving stop, on the selected day"
  ).to.deep.equal(["2026-07-15"]);
  expect(el.shadowRoot!.querySelector('[part="grid"]')!.getAttribute("aria-readonly")).to.equal("true");

  let events = 0;
  el.addEventListener("input", () => events++);
  el.addEventListener("change", () => events++);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-07-20"]')!.click();
  dispatchGridKey(el, "Enter");
  await el.updateComplete;
  expect(el.value).to.equal("2026-07-15");
  expect(events).to.equal(0);
});

it("moves roving focus one day left/right with ArrowLeft/ArrowRight", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowRight");
  await el.updateComplete;
  let focused = el.shadowRoot!.querySelector(
    '[data-date="2026-07-16"]'
  ) as HTMLButtonElement;
  expect(focused.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === focused).to.be.true;

  dispatchGridKey(el, "ArrowLeft");
  await el.updateComplete;
  focused = el.shadowRoot!.querySelector(
    '[data-date="2026-07-15"]'
  ) as HTMLButtonElement;
  expect(focused.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === focused).to.be.true;
});

it('does not swap ArrowUp/ArrowDown under dir="rtl" (direction only affects the horizontal inline axis)', async () => {
  const el = (await fixture(
    html`<lr-date-picker dir="rtl" value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowDown");
  await el.updateComplete;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-22"]'
      ) as HTMLButtonElement
    ).getAttribute("tabindex")
  ).to.equal("0");

  dispatchGridKey(el, "ArrowUp");
  await el.updateComplete;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-15"]'
      ) as HTMLButtonElement
    ).getAttribute("tabindex")
  ).to.equal("0");
});

it("moves roving focus one week up/down with ArrowUp/ArrowDown", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowDown");
  await el.updateComplete;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-22"]'
      ) as HTMLButtonElement
    ).getAttribute("tabindex")
  ).to.equal("0");

  dispatchGridKey(el, "ArrowUp");
  await el.updateComplete;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-15"]'
      ) as HTMLButtonElement
    ).getAttribute("tabindex")
  ).to.equal("0");
});

it("clamps the day-of-month on PageDown instead of rolling over into the wrong month", async () => {
  // Regression test: PageUp/PageDown used to build the target date via plain
  // `new Date(year, month+1, current.getDate())` construction, which the
  // Date constructor silently overflows into the *following* month when the
  // current day-of-month doesn't exist there. From Jan 31, adding one month
  // that way lands on Mar 3 (Feb only has 28 days in 2026), skipping
  // February's grid entirely instead of landing inside it.
  const el = (await fixture(
    html`<lr-date-picker value="2026-01-31"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const title = () =>
    el
      .shadowRoot!.querySelector('[part="title"]')!
      .textContent!.trim()
      .toLowerCase();

  dispatchGridKey(el, "PageDown");
  await el.updateComplete;
  expect(title()).to.contain("february");
  const focused = el.shadowRoot!.querySelector(
    '[data-date="2026-02-28"]'
  ) as HTMLButtonElement;
  expect(
    focused != null,
    "expected Jan 31 + 1 month to clamp to Feb 28"
  ).to.equal(true);
  expect(focused.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === focused).to.be.true;
});

it("moves focus to the first/last day of the month with Home/End", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "Home");
  await el.updateComplete;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-01"]'
      ) as HTMLButtonElement
    ).getAttribute("tabindex")
  ).to.equal("0");

  dispatchGridKey(el, "End");
  await el.updateComplete;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[data-date="2026-07-31"]'
      ) as HTMLButtonElement
    ).getAttribute("tabindex")
  ).to.equal("0");
});

it("commits the currently-focused day with Enter or Space", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowRight"); // focus moves to 2026-07-16, nothing committed yet
  await el.updateComplete;
  expect(el.value).to.equal("2026-07-15");

  setTimeout(() => dispatchGridKey(el, "Enter"));
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-16");

  dispatchGridKey(el, "ArrowLeft"); // focus moves to 2026-07-15
  await el.updateComplete;
  setTimeout(() => dispatchGridKey(el, " ")); // Space also commits
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-15");
});

it("keeps exactly one grid cell in the roving tab order after moving focus", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowRight");
  await el.updateComplete;

  const inTabOrder = el.shadowRoot!.querySelectorAll(
    '[part~="day"][tabindex="0"]'
  );
  expect(inTabOrder.length).to.equal(1);
  expect(
    (requiredItem(inTabOrder, 0, 'roving day') as HTMLElement).dataset['date'],
  ).to.equal("2026-07-16");
});

it("crosses a month boundary when ArrowRight moves past the last day of the month", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-31"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowRight");
  await el.updateComplete;

  const title = el
    .shadowRoot!.querySelector('[part="title"]')!
    .textContent!.trim()
    .toLowerCase();
  expect(title).to.contain("august");
  const focused = el.shadowRoot!.querySelector(
    '[data-date="2026-08-01"]'
  ) as HTMLButtonElement;
  expect(
    focused != null,
    "expected the next day, in August, to be rendered"
  ).to.equal(true);
  expect(focused.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === focused).to.be.true;
});

it("crosses a month boundary backwards when ArrowLeft moves before the first day of the month", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-01"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  dispatchGridKey(el, "ArrowLeft");
  await el.updateComplete;

  const title = el
    .shadowRoot!.querySelector('[part="title"]')!
    .textContent!.trim()
    .toLowerCase();
  expect(title).to.contain("june");
  const focused = el.shadowRoot!.querySelector(
    '[data-date="2026-06-30"]'
  ) as HTMLButtonElement;
  expect(
    focused != null,
    "expected the previous day, in June, to be rendered"
  ).to.equal(true);
  expect(focused.getAttribute("tabindex")).to.equal("0");
});

it("defaults the nav-button labels to English but lets them be overridden for other locales", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="previous"]')!
      .getAttribute("aria-label")
  ).to.equal("Previous month");
  expect(
    el.shadowRoot!.querySelector('[part="next"]')!.getAttribute("aria-label")
  ).to.equal("Next month");

  el.previousLabel = "Mois précédent";
  el.nextLabel = "Mois suivant";
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="previous"]')!
      .getAttribute("aria-label")
  ).to.equal("Mois précédent");
  expect(
    el.shadowRoot!.querySelector('[part="next"]')!.getAttribute("aria-label")
  ).to.equal("Mois suivant");
});

it("keeps the ISO model Gregorian while localizing visible Persian digits", async () => {
  const el = (await fixture(
    html`<lr-date-picker
      value="2026-07-01"
      locale="fa-IR"
      with-week-numbers
    ></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector(
    '[data-date="2026-07-01"]'
  ) as HTMLButtonElement;
  const expectedDay = new Intl.NumberFormat("fa-IR").format(1);
  const expectedLabel = new Intl.DateTimeFormat("fa-IR", {
    calendar: "gregory",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(2026, 6, 1));
  expect(cell.textContent?.trim()).to.equal(expectedDay);
  expect(cell.getAttribute("aria-label")).to.equal(expectedLabel);
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).to.equal(
    new Intl.DateTimeFormat("fa-IR", {
      calendar: "gregory",
      month: "long",
      year: "numeric",
    }).format(new Date(2026, 6, 1))
  );
  expect(
    el.shadowRoot!.querySelector('[part="weeknumber"]')!.textContent
  ).to.match(/[۰-۹]+/);
});

it("focuses the real (non-outside) copy of a date duplicated between two with-outside-days grids, not the greyed one", async () => {
  // Regression test: with with-outside-days + months="2", a date near the
  // seam between the two visible months renders twice -- once as a trailing
  // outside day of month 1's grid, once as a real day of month 2's grid (or
  // the mirror case at the leading edge). Both copies used to be eligible to
  // compute focused=true, producing two tabindex="0" cells for the same
  // date and leaving updated()'s post-navigation `.focus()` query to grab
  // whichever copy came first in DOM order -- the greyed-out outside one.
  const el = (await fixture(html`
    <lr-date-picker
      months="2"
      with-outside-days
      first-day-of-week="mon"
    ></lr-date-picker>
  `)) as LyraDatePicker;
  el.goToDate("2026-07-01");
  await el.updateComplete;

  // July's grid (Mon-first) runs Jun 29 - Aug 9, so Aug 5 also renders as a
  // trailing outside day there, in addition to being a real day in August's
  // own grid -- two [data-date="2026-08-05"] cells while both months stay
  // on screen throughout (Jul 1 + 5 * 7 days = Aug 5, always inside the
  // already-visible July/August window).
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  for (let i = 0; i < 5; i++) {
    grid.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
  }
  await el.updateComplete;

  const copies = el.shadowRoot!.querySelectorAll('[data-date="2026-08-05"]');
  expect(
    copies,
    "expected the duplicated date to render in both month grids"
  ).to.have.length(2);

  const focusable = el.shadowRoot!.querySelectorAll(
    '[data-date="2026-08-05"][tabindex="0"]'
  );
  expect(
    focusable,
    "expected exactly one focusable copy of the duplicated date"
  ).to.have.length(1);

  const realCopy = focusable[0] as HTMLButtonElement;
  expect(
    realCopy.getAttribute("part"),
    "the focusable copy must be the real, non-outside day"
  ).to.not.contain("day-outside");
  expect(
    el.shadowRoot!.activeElement === realCopy,
    "DOM focus should land on the real copy, not the greyed outside one"
  ).to.be.true;
});

it("clear() resets the value and emits input + change", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  setTimeout(() => el.clear());
  await oneEvent(el, "change");
  expect(el.value).to.equal("");
});

it("goToToday() navigates the view to the current month and focuses today", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-01-01"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  el.goToToday();
  await el.updateComplete;

  const today = new Date();
  const cell = el.shadowRoot!.querySelector(
    `[data-date="${iso(today)}"]`
  ) as HTMLButtonElement;
  expect(
    cell != null,
    "expected today to be rendered after goToToday()"
  ).to.equal(true);
  expect(cell.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === cell).to.be.true;
});

it("goToToday() focuses today itself, not yesterday, when disable-future is set", async () => {
  // Regression test: goToDate()/goToToday() kept the passed Date's
  // time-of-day (goToToday() passes `new Date()`, whose hours/minutes are
  // whatever the wall clock happens to be) while isDisabled() compares
  // against a midnight-normalized `today` -- so any time after midnight
  // made `focusedDate > today` true, misclassifying today itself as a
  // disabled future date and bumping the roving focus back to yesterday.
  const el = (await fixture(
    html`<lr-date-picker disable-future></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  el.goToToday();
  await el.updateComplete;

  const today = new Date();
  const cell = el.shadowRoot!.querySelector(
    `[data-date="${iso(today)}"]`
  ) as HTMLButtonElement;
  expect(
    cell != null,
    "expected today to be rendered after goToToday()"
  ).to.equal(true);
  expect(
    cell.disabled,
    "today itself must remain selectable under disable-future"
  ).to.be.false;
  expect(cell.getAttribute("tabindex")).to.equal("0");
  expect(el.shadowRoot!.activeElement === cell).to.be.true;
});

it("goToDate() normalizes a Date argument carrying a time-of-day to local midnight", async () => {
  const el = (await fixture(
    html`<lr-date-picker disable-future></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const now = new Date();
  const withTimeOfDay = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59
  );
  el.goToDate(withTimeOfDay);
  await el.updateComplete;

  const cell = el.shadowRoot!.querySelector(
    `[data-date="${iso(now)}"]`
  ) as HTMLButtonElement;
  expect(cell.disabled).to.be.false;
  expect(el.shadowRoot!.activeElement === cell).to.be.true;
});

it("pairs overflow-y with overflow-x on each month's horizontal scroll region, mirroring lr-stepper/lr-widget (avoids a phantom vertical scrollbar)", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  const region = el.shadowRoot!.querySelector(".calendar-scroll") as HTMLElement;
  const computed = getComputedStyle(region);
  expect(computed.overflowX).to.equal("auto");
  expect(computed.overflowY).to.equal("hidden");
});

it("leaves a single month that fits its allocation completely unmasked (regression)", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await settle();
  const region = el.shadowRoot!.querySelector(".calendar-scroll") as HTMLElement;
  expect(region.scrollWidth - region.clientWidth).to.be.at.most(1);
  const computed = getComputedStyle(region);
  const maskImage =
    computed.getPropertyValue("mask-image") ||
    computed.getPropertyValue("-webkit-mask-image");
  expect(maskImage).to.equal("none");
});

it("shows a mask-image edge fade on a month's scroll region once it overflows, matching lr-stepper/lr-widget", async () => {
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px; max-inline-size: 100%; overflow: auto">
      <lr-date-picker
        value="2026-07-15"
        size="xl"
        style="inline-size: 100%; max-inline-size: 100%"
      ></lr-date-picker>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-date-picker") as LyraDatePicker;
  await el.updateComplete;
  await settle();
  const region = el.shadowRoot!.querySelector(".calendar-scroll") as HTMLElement;
  expect(region.scrollWidth).to.be.greaterThan(region.clientWidth);
  const computed = getComputedStyle(region);
  const maskImage =
    computed.getPropertyValue("mask-image") ||
    computed.getPropertyValue("-webkit-mask-image");
  expect(maskImage).to.not.equal("none");
  expect(maskImage).to.contain("gradient");
});

it('uses distinct logical start, middle, and end masks in LTR and RTL', async () => {
  const maskImage = (region: HTMLElement): string =>
    getComputedStyle(region).getPropertyValue('mask-image') ||
    getComputedStyle(region).getPropertyValue('-webkit-mask-image');
  const setEdges = (
    region: HTMLElement,
    start: boolean,
    end: boolean,
  ): string => {
    region.toggleAttribute('data-scroll-overflow', true);
    region.toggleAttribute('data-scroll-start', start);
    region.toggleAttribute('data-scroll-end', end);
    return maskImage(region);
  };

  const ltr = (await fixture(html`
    <div style="inline-size: 320px">
      <lr-date-picker
        size="xl"
        value="2026-07-15"
        style="inline-size: 100%; --lr-mask-opaque: rgb(1, 2, 3)"
      ></lr-date-picker>
    </div>
  `)) as HTMLElement;
  const rtl = (await fixture(html`
    <div dir="rtl" style="inline-size: 320px">
      <lr-date-picker
        size="xl"
        value="2026-07-15"
        style="inline-size: 100%; --lr-mask-opaque: rgb(1, 2, 3)"
      ></lr-date-picker>
    </div>
  `)) as HTMLElement;
  const ltrRegion = ltr.querySelector<LyraDatePicker>('lr-date-picker')!
    .shadowRoot!.querySelector<HTMLElement>('.calendar-scroll')!;
  const rtlRegion = rtl.querySelector<LyraDatePicker>('lr-date-picker')!
    .shadowRoot!.querySelector<HTMLElement>('.calendar-scroll')!;

  const ltrStart = setEdges(ltrRegion, true, false);
  const ltrMiddle = setEdges(ltrRegion, true, true);
  const ltrEnd = setEdges(ltrRegion, false, true);
  const rtlStart = setEdges(rtlRegion, true, false);
  const rtlMiddle = setEdges(rtlRegion, true, true);
  const rtlEnd = setEdges(rtlRegion, false, true);

  expect(ltrStart, 'one obscured LTR start edge').to.not.equal(ltrMiddle);
  expect(ltrEnd, 'one obscured LTR end edge').to.not.equal(ltrMiddle);
  expect(ltrStart, 'the two LTR edge directions differ').to.not.equal(ltrEnd);
  expect(rtlStart, 'one obscured RTL start edge').to.not.equal(rtlMiddle);
  expect(rtlEnd, 'one obscured RTL end edge').to.not.equal(rtlMiddle);
  expect(rtlStart, 'the two RTL edge directions differ').to.not.equal(rtlEnd);
  expect(rtlStart, 'RTL swaps the logical start fade physically').to.equal(ltrEnd);
  expect(rtlEnd, 'RTL swaps the logical end fade physically').to.equal(ltrStart);
});

it('removes every one-sided date-picker overflow mask under forced colors in both directions', async () => {
  try {
    await setForcedColors('active');
    for (const direction of ['ltr', 'rtl'] as const) {
      const wrapper = (await fixture(html`
        <div dir=${direction} style="inline-size: 320px">
          <lr-date-picker size="xl" value="2026-07-15"></lr-date-picker>
        </div>
      `)) as HTMLElement;
      const region = wrapper.querySelector<LyraDatePicker>('lr-date-picker')!
        .shadowRoot!.querySelector<HTMLElement>('.calendar-scroll')!;
      region.toggleAttribute('data-scroll-overflow', true);
      region.toggleAttribute('data-scroll-end', true);
      const mask =
        getComputedStyle(region).getPropertyValue('mask-image') ||
        getComputedStyle(region).getPropertyValue('-webkit-mask-image');
      expect(mask, `${direction} forced-colors overflow mask`).to.equal('none');
    }
  } finally {
    await setForcedColors('none');
  }
});

it('keeps the selected preset background independent from its border and foreground hooks', async () => {
  const el = (await fixture(html`
    <lr-date-picker
      mode="range"
      value="2026-08-13/2026-08-19"
      style="
        --lr-date-picker-preset-selected-bg: rgb(1, 2, 3);
        --lr-date-picker-preset-selected-border-color: rgb(4, 5, 6);
        --lr-date-picker-preset-selected-color: rgb(7, 8, 9);
      "
    ></lr-date-picker>
  `)) as LyraDatePicker;
  el.presets = [{ label: 'Last week', start: '2026-08-13', end: '2026-08-19' }];
  await el.updateComplete;

  const preset = el.shadowRoot!.querySelector<HTMLElement>('[part~="preset-button"]')!;
  expect(getComputedStyle(preset).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(preset).borderColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(preset).color).to.equal('rgb(7, 8, 9)');
});

it("lets the component-scoped disabled opacity override the shared fallback", async () => {
  const el = (await fixture(html`
    <lr-date-picker
      value="2026-07-15"
      disabled
      style="--lr-opacity-disabled: 0.42; --lr-date-picker-disabled-opacity: 0.63"
    ></lr-date-picker>
  `)) as LyraDatePicker;
  const day = el.shadowRoot!.querySelector(
    '[part~="day"]'
  ) as HTMLButtonElement;
  expect(day.disabled).to.be.true;
  expect(getComputedStyle(day).opacity).to.equal("0.63");
});

it("clamps goToDate() to min/max instead of navigating to an out-of-range date", async () => {
  const el = (await fixture(
    html`<lr-date-picker min="2026-07-10" max="2026-07-20"></lr-date-picker>`
  )) as LyraDatePicker;
  el.goToDate("2026-08-05");
  await el.updateComplete;

  const title = el
    .shadowRoot!.querySelector('[part="title"]')!
    .textContent!.trim()
    .toLowerCase();
  expect(
    title,
    "expected the view to clamp into July instead of jumping to August"
  ).to.contain("july");
  const focused = el.shadowRoot!.querySelector(
    '[data-date="2026-07-20"]'
  ) as HTMLButtonElement;
  expect(focused != null, "expected the view to clamp to max").to.equal(true);
  expect(el.shadowRoot!.activeElement === focused).to.be.true;
});

it("has at least one focusable day cell when nothing is selected yet", async () => {
  const el = (await fixture(
    html`<lr-date-picker></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const focusable = el.shadowRoot!.querySelectorAll(
    '[part~="day"][tabindex="0"]'
  );
  expect(focusable.length).to.be.at.least(1);
});

it("does not let the empty-grid fallback focus land on a disabled day 1", async () => {
  // Regression test: renderDay()'s fallback focus calculation, when there's
  // no focusedDate and no selection, used to unconditionally fall back to
  // "day 1 of the currently-shown month" as the sole tabindex="0" cell, with
  // no isDisabled() check at all. A realistic `disable-past` picker opened on
  // any day other than the 1st has day 1 disabled while today is enabled --
  // yet the old fallback still assigned tabindex="0" to disabled day 1.
  // `min` is set a few days past the 1st of the current month so day 1 is
  // guaranteed out-of-range regardless of which day of the month the test
  // actually runs on (no system-clock mocking needed).
  const today = new Date();
  const min = new Date(today.getFullYear(), today.getMonth(), 1);
  min.setDate(min.getDate() + 3);
  const el = (await fixture(
    html`<lr-date-picker disable-past min=${iso(min)}></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  const focusable = el.shadowRoot!.querySelectorAll(
    '[part~="day"][tabindex="0"]'
  );
  expect(focusable.length, "expected exactly one focusable day cell").to.equal(
    1
  );
  const focused = focusable[0] as HTMLButtonElement;
  expect(
    focused.disabled,
    "the fallback focus must never land on a disabled day"
  ).to.be.false;
});

it("renormalizes the roving date when a dynamic minimum disables the selected day", async () => {
  const el = (await fixture(
    html`<lr-date-picker value="2026-07-15" min="2026-07-01"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;

  el.min = "2026-07-20";
  await el.updateComplete;

  const focusable = el.shadowRoot!.querySelectorAll(
    '[part~="day"][tabindex="0"]'
  );
  expect(
    focusable.length,
    "expected one roving focus target after the constraint update"
  ).to.equal(1);
  const focused = requiredItem(focusable, 0, 'focusable day') as HTMLButtonElement;
  expect(
    focused.dataset['date'],
    "expected focus to move to the nearest enabled day"
  ).to.equal("2026-07-20");
  expect(focused.disabled, "the roving focus target must be enabled").to.be
    .false;
});

it("never lands keyboard focus on a disabled day", async () => {
  const el = (await fixture(
    html`<lr-date-picker min="2026-01-15" value="2026-01-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  grid.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await el.updateComplete;
  const focused = el.shadowRoot!.querySelector(
    '[part~="day"][tabindex="0"]'
  ) as HTMLButtonElement;
  expect(focused.disabled).to.be.false;
});

it("skips over a run of disabled days to find the next enabled one", async () => {
  const el = (await fixture(
    html`<lr-date-picker min="2026-01-10" value="2026-01-10"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  // From Jan 10 (the min), ArrowLeft would naively land on Jan 9 -- and every
  // day before the 10th is disabled -- so focus must skip clear past all of
  // them to the closest enabled day in that direction, if any exists; here
  // none exists in January, so focus should not move onto a disabled cell.
  grid.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await el.updateComplete;
  const focused = el.shadowRoot!.querySelector(
    '[part~="day"][tabindex="0"]'
  ) as HTMLButtonElement;
  expect(focused.disabled).to.be.false;
});

it("disables the prev/next nav buttons when the picker itself is disabled", async () => {
  const el = (await fixture(
    html`<lr-date-picker disabled></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const prev = el.shadowRoot!.querySelector(
    '[part="previous"]'
  ) as HTMLButtonElement;
  const next = el.shadowRoot!.querySelector(
    '[part="next"]'
  ) as HTMLButtonElement;
  expect(prev.disabled).to.be.true;
  expect(next.disabled).to.be.true;
});

it("keeps month navigation available while the picker is readonly", async () => {
  const el = (await fixture(
    html`<lr-date-picker readonly value="2026-07-15"></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const prev = el.shadowRoot!.querySelector(
    '[part="previous"]'
  ) as HTMLButtonElement;
  const next = el.shadowRoot!.querySelector(
    '[part="next"]'
  ) as HTMLButtonElement;
  expect(prev.disabled).to.be.false;
  expect(next.disabled).to.be.false;
  next.click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[data-date="2026-08-15"]'), "browsing reaches August").to.exist;
  expect(el.value, "browsing never changes the value").to.equal("2026-07-15");
});

// -- Lifecycle super calls ---------------------------------------------------
it("chains willUpdate() to super.willUpdate() so a mixin layered under LyraElement would still run", async () => {
  // No shared mixin actually overrides willUpdate() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself
  // -- the exact hook a future mixin would extend -- and confirm it actually fires.
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    "willUpdate"
  );
  const original = (
    LitElement.prototype as unknown as {
      willUpdate?: (changed: PropertyValues) => void;
    }
  ).willUpdate;
  let called = false;
  (
    LitElement.prototype as unknown as {
      willUpdate: (changed: PropertyValues) => void;
    }
  ).willUpdate = function (this: LitElement, changed: PropertyValues) {
    called = true;
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(
      html`<lr-date-picker></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { willUpdate: unknown }).willUpdate =
        original;
    } else {
      delete (LitElement.prototype as unknown as { willUpdate?: unknown })
        .willUpdate;
    }
  }
});

it("chains updated() to super.updated() so a mixin layered under LyraElement would still run", async () => {
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    "updated"
  );
  const original = (
    LitElement.prototype as unknown as {
      updated?: (changed: PropertyValues) => void;
    }
  ).updated;
  let called = false;
  (
    LitElement.prototype as unknown as {
      updated: (changed: PropertyValues) => void;
    }
  ).updated = function (this: LitElement, changed: PropertyValues) {
    called = true;
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(
      html`<lr-date-picker></lr-date-picker>`
    )) as LyraDatePicker;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { updated: unknown }).updated =
        original;
    } else {
      delete (LitElement.prototype as unknown as { updated?: unknown }).updated;
    }
  }
});

it("keeps single and partial range date views mode-correct", async () => {
  const el = await fixture<LyraDatePicker>(html`
    <lr-date-picker value="2026-07-10"></lr-date-picker>
  `);

  expect(el.valueAsRange.from).to.equal(null);
  expect(el.valueAsRange.to).to.equal(null);

  el.mode = "range";
  await el.updateComplete;
  expect(el.valueAsDate).to.equal(null);
  expect(el.valueAsRange.from?.getDate()).to.equal(10);
  expect(el.valueAsRange.to).to.equal(null);

  el.valueAsRange = { from: new Date(2026, 6, 12), to: null };
  expect(el.value).to.equal("2026-07-12");

  el.valueAsRange = { from: null, to: new Date(2026, 6, 20) };
  expect(el.value).to.equal("");

  el.valueAsRange = { from: new Date(NaN), to: new Date(2026, 6, 20) };
  expect(el.value).to.equal("");
});

it("pages a two-month calendar by one month when page-by is single", async () => {
  const el = await fixture<LyraDatePicker>(html`
    <lr-date-picker
      value="2026-07-15"
      months="2"
      page-by="single"
    ></lr-date-picker>
  `);
  const titles = (): string[] =>
    Array.from(
      el.shadowRoot!.querySelectorAll<HTMLElement>('[part="month-label"]'),
      (title) => title.textContent!.trim()
    );
  const before = titles();

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next"]')!.click();
  await el.updateComplete;

  const after = titles();
  expect(after[0]).to.equal(before[1]);
});

it("leaves the decade view unchanged when its title cannot advance farther", async () => {
  const el = await fixture<LyraDatePicker>(html`
    <lr-date-picker view="decades" value="2026-07-15"></lr-date-picker>
  `);
  let changes = 0;
  el.addEventListener("lr-view-change", () => changes++);

  el.shadowRoot!
    .querySelector<HTMLButtonElement>('[part="title"]')!
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await el.updateComplete;

  expect(el.view).to.equal("decades");
  expect(changes).to.equal(0);
});

for (const view of ['days', 'months'] as const) {
  it(`leaves modified arrows and held activation alone in the ${view} grid`, async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker today="2026-07-15" .view=${view}></lr-date-picker>`);
    const cell = el.shadowRoot!.querySelector<HTMLElement>('[tabindex="0"]')!;
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true });
    cell.dispatchEvent(arrow);
    expect(arrow.defaultPrevented).to.equal(false);
    cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
    expect(el.value).to.equal('');
    expect(el.view).to.equal(view);
  });
}

it('exposes today independently of the selected day and period', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker today="2026-07-01" value="2026-06-29"
    with-outside-days months="2"></lr-date-picker>`);
  for (const view of ['days', 'months', 'years', 'decades'] as const) {
    el.view = view;
    await el.updateComplete;
    const current = el.shadowRoot!.querySelectorAll('[aria-current="date"]');
    expect(current.length, view).to.equal(1);
    expect(current[0]!.part.contains(view === 'days' ? 'day-today' : 'view-item-today')).to.equal(true);
  }
});

it('includes the previously selected date in both value notifications', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-01"></lr-date-picker>`);
  const input = oneEvent(el, 'lr-input');
  const change = oneEvent(el, 'lr-change');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-07-03"]')!.click();
  for (const event of await Promise.all([input, change])) {
    expect(event.detail).to.deep.equal({ value: '2026-07-03', previousValue: '2026-07-01' });
  }
});

it('ignores a disabled-date array whose length cannot be inspected', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-01"></lr-date-picker>`);
  el.disabledDates = new Proxy(['2026-07-03'], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('unreadable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-07-03"]')!.disabled).to.equal(false);
});

it('uses Gregorian calendar dates for an explicitly non-Gregorian display locale', async () => {
  const locale = 'en-u-ca-islamic';
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker locale=${locale} value="2026-07-01"></lr-date-picker>`);
  const expected = new Intl.DateTimeFormat(locale, { calendar: 'gregory', day: 'numeric', month: 'long',
    year: 'numeric', weekday: 'long' }).format(new Date(2026, 6, 1));
  expect(el.shadowRoot!.querySelector('[data-date="2026-07-01"]')!.getAttribute('aria-label')).to.equal(expected);
});

for (const view of ['days', 'months', 'years', 'decades'] as const) {
  it(`announces the displayed ${view} page after navigation`, async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15" locale="en"
      .view=${view} months="2"></lr-date-picker>`);
    const messages = () => Array.from(
      document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`), child => child.textContent,
    );
    const titles = () => Array.from(el.shadowRoot!.querySelectorAll('[part="month-label"]'), node => node.textContent!.trim());
    const page = () => new Intl.ListFormat('en').format(titles());
    expect(messages()).not.to.include(page());
    for (const part of ['next', 'previous', 'next']) {
      const before = messages().length;
      el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!.click();
      await el.updateComplete;
      expect(messages().slice(before)).to.deep.equal([page()]);
    }
  });
}

it('distinguishes selected, hovered and pressed calendar days in forced colors', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker today="2026-07-10" value="2026-07-15"></lr-date-picker>`);
  const day = (date: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)!;
  const target = day('2026-07-16');
  try {
    await setForcedColors('active');
    await hoverUntilMatched(target, 'unselected day receives the pointer');
    expect(getComputedStyle(day('2026-07-15')).outlineStyle).to.equal('solid');
    expect(getComputedStyle(target).outlineStyle).to.equal('dashed');
    await sendMouse({ type: 'down', button: 'left' });
    await waitUntil(() => getComputedStyle(target).outlineStyle === 'double');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('mixes range-day hover and press over the range fill instead of replacing it', async () => {
  const el = (await fixture(
    html`<lr-date-picker
      mode="range"
      value="2026-06-10/2026-06-20"
      style="--lr-date-picker-range-bg: rgb(200, 0, 0)"
    ></lr-date-picker>`
  )) as LyraDatePicker;
  await el.updateComplete;
  const inner = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="day-range-inner"]')!;
  expect(getComputedStyle(inner).backgroundImage).to.equal('none');
  try {
    await hoverUntilMatched(inner, 'the pointer never hovered the range day');
    await waitUntil(() => getComputedStyle(inner).backgroundImage !== 'none', 'hover never painted');
    expect(getComputedStyle(inner).backgroundColor).to.equal('rgb(200, 0, 0)');
  } finally {
    await resetMouse();
  }
});

it("routes the radius token to preset buttons and scales the month title with the size tier", async () => {
  const sizes = new Map<string, number>();
  for (const size of ['2xs', 'm', 'xl']) {
    const el = (await fixture(html`
      <lr-date-picker mode="range" size=${size} style="--lr-date-picker-radius: 11px"></lr-date-picker>
    `)) as LyraDatePicker;
    el.presets = [{ label: 'Last week', start: '2026-08-13', end: '2026-08-19' }];
    await el.updateComplete;
    const preset = el.shadowRoot!.querySelector<HTMLElement>('[part~="preset-button"]')!;
    expect(getComputedStyle(preset).borderTopLeftRadius).to.equal('11px');
    const title = el.shadowRoot!.querySelector<HTMLElement>('[part="title"]')!;
    sizes.set(size, Number.parseFloat(getComputedStyle(title).fontSize));
  }
  expect(sizes.get('2xs')!).to.be.lessThan(sizes.get('m')!);
  expect(sizes.get('xl')!).to.be.greaterThan(sizes.get('m')!);
});

it('rejects a pick disabled during its change request', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15"></lr-date-picker>`);
  el.addEventListener('lr-change-request', () => { el.max = '2026-07-16'; });
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-07-20"]')!.click();
  expect(el.value).to.equal('2026-07-15');
});
