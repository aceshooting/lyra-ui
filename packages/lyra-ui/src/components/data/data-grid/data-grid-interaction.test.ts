import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import { activateNonmodalOverlay } from '../../../internal/nonmodal-overlay-manager.js';
import { type Person, columns, rows, dataGrid, delay, sinkElement, sinkTexts, header, expectInteractionTokens } from '../../../../test/data-grid.js';


it("relays toolbar-search focus and blur once as bubbling composed native events", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-data-grid
        with-search
        label="People"
        .columns=${columns}
        .data=${rows}
      ></lr-data-grid>
      <button type="button">Outside</button>
    </div>
  `)) as HTMLElement;
  const element = wrapper.querySelector("lr-data-grid") as unknown as LyraDataGrid<Person>;
  const outside = wrapper.querySelector("button")!;
  await element.updateComplete;
  const observed: FocusEvent[] = [];
  wrapper.addEventListener("focus", (event) =>
    observed.push(event as FocusEvent)
  );
  wrapper.addEventListener("blur", (event) =>
    observed.push(event as FocusEvent)
  );

  const search =
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
  search.focus();
  outside.focus();

  expect(observed.length).to.equal(2);
  expect(observed.map((event) => event.type)).to.deep.equal(["focus", "blur"]);
  expect(observed.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(observed.every((event) => event.bubbles && event.composed)).to.be.true;
  expect(observed.every((event) => event.target === element)).to.be.true;
  expect(observed[1]?.relatedTarget === outside).to.be.true;
});

it("resolves the toolbar search placeholder from the inherited quiet-text token", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      with-search
      label="People"
      style="--lr-color-text-quiet: rgb(1, 2, 3)"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const search =
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;

  expect(getComputedStyle(search, "::placeholder").color).to.equal(
    "rgb(1, 2, 3)"
  );
});

it("renders a localized, keyboard-reachable clear button once the toolbar search has a value, and hides it again once empty", async () => {
  const element = await dataGrid(html`
    <lr-data-grid with-search label="People" .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const search =
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;

  expect(element.shadowRoot!.querySelector('[part="search-clear"]') === null).to.be.true;

  search.value = "ada";
  search.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await element.updateComplete;

  const clearButton =
    element.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]');
  expect(clearButton).to.not.equal(null);
  expect(clearButton!.tagName).to.equal("BUTTON");
  expect(clearButton!.getAttribute("type")).to.equal("button");
  expect(clearButton!.getAttribute("aria-label")).to.equal("Clear");
  expect(clearButton!.tabIndex).to.equal(0);

  clearButton!.click();
  await element.updateComplete;

  expect(search.value).to.equal("");
  expect(element.query).to.equal("");
  expect(element.shadowRoot!.activeElement === search).to.be.true;
  expect(element.shadowRoot!.querySelector('[part="search-clear"]') === null).to.be.true;
});

it("renders a localized, keyboard-reachable clear button on the per-column filter panel once it has a value", async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const filterButton =
    element.shadowRoot!.querySelector<HTMLButtonElement>('[part~="filter-button"]')!;
  filterButton.click();
  await element.updateComplete;
  const filter = element.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="filter-panel"] input[type="search"]'
  )!;

  expect(
    element.shadowRoot!.querySelector('[part="filter-panel"] [part~="filter-panel-clear"]') ===
      null
  ).to.be.true;

  filter.value = "compiler";
  filter.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await element.updateComplete;

  const clearButton = element.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="filter-panel"] [part~="filter-panel-clear"]'
  );
  expect(clearButton).to.not.equal(null);
  expect(clearButton!.tagName).to.equal("BUTTON");
  expect(clearButton!.getAttribute("type")).to.equal("button");
  expect(clearButton!.getAttribute("aria-label")).to.equal("Clear");

  const eventPromise = oneEvent(element, "lr-filter-change");
  clearButton!.click();
  const event = await eventPromise;
  await element.updateComplete;

  expect(event.detail.filters).to.deep.equal([]);
  expect(filter.value).to.equal("");
  expect(element.shadowRoot!.activeElement === filter).to.be.true;
  expect(
    element.shadowRoot!.querySelector('[part="filter-panel"] [part~="filter-panel-clear"]') ===
      null
  ).to.be.true;
});

it("normalizes search and page-size native chrome against the grid palette, replacing the suppressed search-cancel glyph with the component's own clear buttons", async () => {
  const element = await dataGrid(html`
    <lr-data-grid data-lr-theme-scope
      paginate
      with-search
      label="People"
      style="--lr-color-surface: rgb(1, 2, 3); --lr-color-text: rgb(4, 5, 6)"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const search =
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
  const pageSize =
    element.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;
  const filterButton =
    element.shadowRoot!.querySelector<HTMLButtonElement>('[part~="filter-button"]')!;

  filterButton.click();
  await element.updateComplete;
  const filter = element.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="filter-panel"] input[type="search"]'
  )!;

  expect(search !== null).to.equal(true);
  expect(filter !== null).to.equal(true);
  expect(pageSize !== null).to.equal(true);
  if (CSS.supports("selector(input::-webkit-search-cancel-button)")) {
    const nativeDecoration = document.createElement("style");
    nativeDecoration.textContent = `
      [part='search']::-webkit-search-cancel-button,
      [part='filter-panel'] input[type='search']::-webkit-search-cancel-button {
        appearance: auto !important;
        -webkit-appearance: searchfield-cancel-button !important;
        display: block !important;
        opacity: 1 !important;
        pointer-events: auto !important;
      }
    `;
    element.shadowRoot!.append(nativeDecoration);

    const assertNativeCancelReset = async (input: HTMLInputElement): Promise<void> => {
      input.focus();
      let cancelPosition: [number, number] | undefined;
      for (let offset = 2; offset <= 48; offset += 2) {
        input.value = "clear me";
        input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        // Captured fresh each iteration (not once, up front): the sibling `[part='search-clear']`/
        // `[part='filter-panel-clear']` this component now renders once the field is non-empty
        // shrinks the input's own box, so a rect taken before that button ever mounted would place
        // candidates past the input's real right edge -- inside the *new* button's box instead of
        // the native glyph's zone the input itself paints. Re-measuring keeps every candidate
        // inside the input, which is the surface under test here.
        const rect = input.getBoundingClientRect();
        const candidate: [number, number] = [
          Math.round(rect.right - offset),
          Math.round(rect.top + rect.height / 2),
        ];
        await sendMouse({ type: "click", position: candidate });
        if (input.value === "") {
          cancelPosition = candidate;
          break;
        }
      }
      expect(
        cancelPosition !== undefined,
        "positive control exposes the native clear action"
      ).to.equal(true);

      input.value = "keep me";
      input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return new Promise<void>((resolve) => {
        nativeDecoration.remove();
        requestAnimationFrame(() => resolve());
      }).then(async () => {
        await sendMouse({ type: "click", position: cancelPosition! });
        expect(input.value, "component styling removes the native clear action").to.equal("keep me");
        element.shadowRoot!.append(nativeDecoration);
      });
    };

    try {
      await assertNativeCancelReset(search);
      await assertNativeCancelReset(filter);
    } finally {
      nativeDecoration.remove();
      await resetMouse();
    }
  }
  expect(getComputedStyle(pageSize).appearance).to.equal("none");
  expect(pageSize.closest('.page-size-wrapper') !== null).to.equal(true);
  expect(pageSize.closest('.page-size-wrapper')!.querySelector('.page-size-chevron svg') !== null).to.equal(true);
  expect(getComputedStyle(pageSize.options[0]!).backgroundColor).to.equal(
    "rgb(1, 2, 3)"
  );
  expect(getComputedStyle(pageSize.options[0]!).color).to.equal("rgb(4, 5, 6)");
});

it("relays a column-filter editor focus and blur once through the grid host", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-data-grid
        label="People"
        .columns=${columns}
        .data=${rows}
      ></lr-data-grid>
      <button type="button">Outside</button>
    </div>
  `)) as HTMLElement;
  const element = wrapper.querySelector("lr-data-grid") as unknown as LyraDataGrid<Person>;
  const outside = wrapper.querySelector("button")!;
  const filterButton = element.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="filter-button"]'
  )!;
  filterButton.click();
  await element.updateComplete;

  const observed: FocusEvent[] = [];
  wrapper.addEventListener("focus", (event) =>
    observed.push(event as FocusEvent)
  );
  wrapper.addEventListener("blur", (event) =>
    observed.push(event as FocusEvent)
  );
  const filter = element.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="filter-panel"] input'
  )!;
  filter.focus();
  outside.focus();

  expect(observed.length).to.equal(2);
  expect(observed.map((event) => event.type)).to.deep.equal(["focus", "blur"]);
  expect(observed.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(observed.every((event) => event.bubbles && event.composed)).to.be.true;
  expect(observed.every((event) => event.target === element)).to.be.true;
  expect(observed[1]?.relatedTarget === outside).to.be.true;
});

it("keeps declarative loading silent and makes the visible shadow overlay non-live", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      loading
      label="People"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const overlay = element.shadowRoot!.querySelector(
    '[part="loading-overlay"]'
  ) as HTMLElement;
  expect(
    sinkTexts("polite"),
    "initial loading must not announce during mount"
  ).to.deep.equal([]);
  expect(overlay.getAttribute("role")).to.equal(null);
  expect(overlay.getAttribute("aria-live")).to.equal(null);
  expect(
    element
      .shadowRoot!.querySelector('[part="table"]')!
      .getAttribute("aria-busy")
  ).to.equal("true");
});

it("announces every post-mount transition into loading as a new light-DOM addition", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  for (let cycle = 0; cycle < 2; cycle++) {
    element.loading = true;
    await element.updateComplete;
    element.loading = false;
    await element.updateComplete;
  }
  expect(sinkTexts("polite")).to.deep.equal(["Loading…", "Loading…"]);
  expect(
    element.shadowRoot!.querySelector('[part="live-region"]')!.textContent
  ).to.equal("Loading…");
});

it("re-targets loading announcements after cross-document adoption", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  try {
    frameDocument.body.append(element);
    element.loading = true;
    await element.updateComplete;
    expect(
      sinkElement("polite") === null,
      "the old document releases the adopted grid"
    ).to.be.true;
    expect(sinkTexts("polite", frameDocument)).to.deep.equal(["Loading…"]);
  } finally {
    element.remove();
    iframe.remove();
  }
});

it("ref-counts the shared sink away once the last grid disconnects", async () => {
  const first = await dataGrid();
  const second = await dataGrid();
  expect(sinkElement("polite") !== null, "a connected grid holds the sink").to
    .be.true;
  first.remove();
  expect(
    sinkElement("polite") !== null,
    "a still-connected grid keeps it mounted"
  ).to.be.true;
  second.remove();
  expect(sinkElement("polite") === null, "the last disconnect unmounts it").to
    .be.true;
});

/**
 * Unset-regression: extensive positive coverage elsewhere proves these opt-in toggles work when
 * explicitly enabled, but nothing proved the inverse -- that a grid left at its documented
 * defaults renders no column-menu button, no columns-menu toggle, and no search box. A regression
 * making any of them render unconditionally would previously go uncaught.
 */
it("renders no toolbar, search box, columns-menu, or per-column menu button at defaults", async () => {
  const element = await dataGrid(
    html`<lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>`
  );
  expect(element.shadowRoot!.querySelector('[part="toolbar"]') === null).to.be.true;
  expect(element.shadowRoot!.querySelector('[part="search"]') === null).to.be.true;
  expect(element.shadowRoot!.querySelector('[part="columns-menu"]') === null).to.be.true;
  expect(element.shadowRoot!.querySelector('[part="column-menu-button"]') === null).to.be.true;
});

it("sorts from the focused header with Enter and honors localized string overrides", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      with-search
      .strings=${{ search: "Find people" }}
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  expect(
    (element.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement)
      .ariaLabel
  ).to.equal("Find people");
  const header = element.shadowRoot!.querySelector(
    '[part~="header-cell"]'
  ) as HTMLElement;
  const eventPromise = oneEvent(element, "lr-sort-change");
  header.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
    })
  );
  const event = await eventPromise;
  expect(event.detail.sort).to.deep.equal([{ id: "name", desc: false }]);
});

it("paginates client rows, clamps navigation, and reports page-size changes", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      paginate
      page="2"
      page-size="2"
      .pageSizeOptions=${[1, 2]}
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  expect(element.pageCount).to.equal(2);
  expect(element.getVisibleRows().map((row) => row.id)).to.deep.equal([3]);

  const previousEvent = oneEvent(element, "lr-page-change");
  (
    element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
      '[part~="previous-button"]'
    ) as HTMLButtonElement
  ).click();
  expect((await previousEvent).detail).to.deep.equal({ page: 1, pageSize: 2, offset: 0 });
  expect(element.getVisibleRows().map((row) => row.id)).to.deep.equal([1, 2]);

  const size = element.shadowRoot!.querySelector(
    '[part="page-size"]'
  ) as HTMLSelectElement;
  size.value = "1";
  const sizeEvent = oneEvent(element, "lr-page-change");
  size.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  expect((await sizeEvent).detail).to.deep.equal({ page: 1, pageSize: 1, offset: 0 });
  expect(element.pageCount).to.equal(3);
});

it("selects the configured page size in the page-size select, not its first option", async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" paginate .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const size = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;
  expect(size.value).to.equal("20");
  element.pageSize = 50;
  await element.updateComplete;
  expect(size.value).to.equal("50");
});

it("uses the three exact empty/loading/no-results slots", async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" loading .columns=${columns} .data=${rows}>
      <span slot="empty">Empty custom</span>
      <span slot="loading">Loading custom</span>
      <span slot="no-results">No results custom</span>
    </lr-data-grid>
  `);
  expect(element.shadowRoot!.querySelector('slot[name="loading"]')).to.exist;
  element.loading = false;
  element.query = "missing";
  await element.updateComplete;
  expect(element.shadowRoot!.querySelector('slot[name="no-results"]')).to.exist;
});

it("dismisses the column filter panel with Escape through the shared overlay router", async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const trigger = header(element, "team").querySelector<HTMLButtonElement>(
    '[part="filter-button"]'
  )!;
  trigger.focus();
  trigger.click();
  await element.updateComplete;
  const input = element.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="filter-panel"] input'
  )!;
  input.focus();
  await sendKeys({ press: "Escape" });
  await element.updateComplete;

  expect(element.shadowRoot!.querySelector('[part="filter-panel"]') === null).to.be.true;
  expect(element.shadowRoot!.activeElement === trigger).to.be.true;
});

it("dismisses the all-columns panel with Escape through the shared overlay router", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      with-columns-menu
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  // The panel is now an <lr-dropdown>, which routes Escape and focus return through the shared
  // overlay manager itself -- this grid no longer activates a managed overlay of its own for it.
  const menu = element.shadowRoot!.querySelector('[part="columns-menu"]') as HTMLElement & {
    open: boolean;
    updateComplete: Promise<unknown>;
  };
  const trigger = menu.querySelector("lr-button") as HTMLElement;
  trigger.focus();
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await element.updateComplete;
  await menu.updateComplete;
  expect(menu.open, "the menu opened from the keyboard contract").to.equal(true);

  await sendKeys({ press: "Escape" });
  await element.updateComplete;
  await menu.updateComplete;
  await waitUntil(() => menu.open === false, "the menu closes on Escape");
  expect(element.shadowRoot!.activeElement === trigger, "focus returns to the trigger").to.be
    .true;
});

it("commits keyboard resize, rolls back pointer cancellation, and reorders with finished events", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="Movable people"
      resizable
      reorderable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const resizeEvents: Array<{
    columnId: string;
    width: number;
    finished: boolean;
  }> = [];
  element.addEventListener("lr-column-resize", (event) =>
    resizeEvents.push(event.detail)
  );
  header(element, "name").querySelector<HTMLElement>('[part="resize-handle"]')!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await element.updateComplete;
  expect(resizeEvents.at(-1)?.columnId).to.equal("name");
  expect(resizeEvents.at(-1)?.finished).to.equal(true);
  const widthBeforePointer = element.getState().widths?.["name"];

  const handle = header(element, "name").querySelector(
    '[part="resize-handle"]'
  ) as HTMLElement;
  handle.dispatchEvent(
    new PointerEvent("pointerdown", {
      pointerId: 41,
      clientX: 100,
      bubbles: true,
      composed: true,
    })
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 41,
      clientX: 140,
      bubbles: true,
      composed: true,
    })
  );
  handle.dispatchEvent(
    new PointerEvent("pointercancel", {
      pointerId: 41,
      clientX: 140,
      bubbles: true,
      composed: true,
    })
  );
  await element.updateComplete;
  expect(resizeEvents.slice(-2).map((detail) => detail.finished)).to.deep.equal(
    [false, false]
  );
  expect(element.getState().widths?.["name"]).to.equal(widthBeforePointer);

  const moveEvent = oneEvent(element, "lr-column-move");
  header(element, "name").dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      shiftKey: true,
      bubbles: true,
      composed: true,
    })
  );
  const moved = await moveEvent;
  expect(moved.detail).to.deep.equal({
    columnOrder: ["team", "name", "score"],
    columnId: "name",
    finished: true,
  });
  expect(moved.cancelable).to.equal(false);

  const rtl = await dataGrid(html`
    <lr-data-grid
      dir="rtl"
      label="RTL movable"
      reorderable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  header(rtl, "name").dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      shiftKey: true,
      bubbles: true,
      composed: true,
    })
  );
  await rtl.updateComplete;
  expect(rtl.columnOrder).to.deep.equal(["team", "name", "score"]);
});

it("moves and resizes a column from the header keyboard contract", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      reorderable
      resizable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const moved = oneEvent(element, "lr-column-move");
  const move = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  header(element, "name").dispatchEvent(move);
  const moveDetail = (await moved).detail;
  expect(moveDetail.columnOrder).to.deep.equal(["team", "name", "score"]);
  expect(move.defaultPrevented).to.equal(true);
  await element.updateComplete;

  const resized = oneEvent(element, "lr-column-resize");
  const resize = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    bubbles: true,
    cancelable: true,
  });
  header(element, "name").querySelector<HTMLElement>('[part="resize-handle"]')!.dispatchEvent(resize);
  const resizeDetail = (await resized).detail;
  expect(resizeDetail.columnId).to.equal("name");
  expect(resizeDetail.finished).to.equal(true);
  expect(resize.defaultPrevented).to.equal(true);
});

it("walks the grid with every supported navigation key", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      paginate
      page-size="2"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const focused = (): string =>
    element
      .shadowRoot!.querySelector('[data-focus-cell][tabindex="0"]')
      ?.getAttribute("data-row-position") ?? "header";
  const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    element
      .shadowRoot!.querySelector<HTMLElement>(
        '[data-focus-cell][tabindex="0"]'
      )!
      .dispatchEvent(event);
    return event;
  };

  header(element, "name").focus();
  await element.updateComplete;
  expect(focused()).to.equal("header");

  expect(press("ArrowDown").defaultPrevented).to.equal(true);
  await element.updateComplete;
  expect(focused()).to.equal("0");

  press("ArrowRight");
  await element.updateComplete;
  press("ArrowDown");
  await element.updateComplete;
  expect(focused()).to.equal("1");

  press("ArrowUp");
  await element.updateComplete;
  expect(focused()).to.equal("0");

  press("ArrowLeft");
  await element.updateComplete;
  press("PageDown");
  await element.updateComplete;
  expect(focused()).to.equal("1");

  // A page step of two rows from row 1 clamps past row 0 onto the header row.
  press("PageUp");
  await element.updateComplete;
  expect(focused()).to.equal("header");

  press("End");
  await element.updateComplete;
  expect(
    element
      .shadowRoot!.querySelector('[data-focus-cell][tabindex="0"]')!
      .getAttribute("data-column-position")
  ).to.equal("2");

  press("Home", { ctrlKey: true });
  await element.updateComplete;
  expect(focused()).to.equal("header");

  const sorted = oneEvent(element, "lr-sort-change");
  press("Enter");
  expect((await sorted).detail.sort).to.deep.equal([
    { id: "name", desc: false },
  ]);

  press("End", { ctrlKey: true });
  await element.updateComplete;
  const clicked = oneEvent(element, "lr-cell-click");
  press("Enter");
  expect((await clicked).detail.index).to.equal(1);
});

it("reads the page and search term from their own pager and toolbar controls", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      paginate
      with-search
      page-size="1"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const search =
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
  search.value = "compiler";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await element.updateComplete;
  expect(element.query).to.equal("compiler");
  expect(element.page).to.equal(1);

  const sizeSelect =
    element.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;
  const resized = oneEvent(element, "lr-page-change");
  sizeSelect.value = "10";
  sizeSelect.dispatchEvent(new Event("change", { bubbles: true }));
  expect((await resized).detail.pageSize).to.equal(10);
  expect(element.page).to.equal(1);
});

it("resizes a column in the RTL-appropriate direction by pointer and by keyboard", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      dir="rtl"
      label="RTL resize"
      resizable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const before = element.getState().widths?.["name"];
  const keyResized = oneEvent(element, "lr-column-resize");
  header(element, "name").querySelector<HTMLElement>('[part="resize-handle"]')!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  const keyDetail = (await keyResized).detail;
  expect(
    keyDetail.width,
    "RTL treats ArrowRight as a logical decrease"
  ).to.be.lessThan(before ?? keyDetail.width + 1);

  const handle = header(element, "name").querySelector(
    '[part="resize-handle"]'
  ) as HTMLElement;
  const pointerResized = oneEvent(element, "lr-column-resize");
  handle.dispatchEvent(
    new PointerEvent("pointerdown", {
      pointerId: 8,
      clientX: 100,
      bubbles: true,
      composed: true,
    })
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 8,
      clientX: 140,
      bubbles: true,
      composed: true,
    })
  );
  handle.dispatchEvent(
    new PointerEvent("pointerup", {
      pointerId: 8,
      bubbles: true,
      composed: true,
    })
  );
  const pointerDetail = (await pointerResized).detail;
  expect(
    pointerDetail.width,
    "dragging right shrinks the column under RTL"
  ).to.be.lessThan(keyDetail.width);
});

it('keeps a column drag on its owner window after the pointer leaves the handle', async () => {
  const element = await dataGrid(html`<lr-data-grid label="People" resizable .columns=${columns} .data=${rows}></lr-data-grid>`);
  const handle = header(element, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!;
  const details: Array<{ width: number; finished: boolean }> = [];
  element.addEventListener('lr-column-resize', (event) => details.push(event.detail));
  handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 819, clientX: 100, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 820, clientX: 170 }));
  expect(details.length).to.equal(0);
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 819, clientX: 140 }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 819, clientX: 140 }));
  expect(details.some((detail) => !detail.finished)).to.equal(true);
  expect(details.at(-1)?.finished).to.equal(true);
});

it("ignores a page-size select whose value getter is not a usable primitive", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      paginate
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const sizeSelect = element.shadowRoot!.querySelector(
    '[part="page-size"]'
  ) as HTMLSelectElement;
  Object.defineProperty(sizeSelect, "value", {
    configurable: true,
    get: () => undefined as unknown as string,
  });
  sizeSelect.dispatchEvent(new Event("change", { bubbles: true }));
  await element.updateComplete;
  expect(
    element.pageSize,
    "a control the guard rejects leaves pageSize untouched"
  ).to.equal(20);
});

it("moves plain Home and End focus within the current row rather than to the header or grid edges", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const secondCell = element.shadowRoot!.querySelector(
    '[role="gridcell"][data-row-position="1"][data-column-position="1"]'
  ) as HTMLElement;
  secondCell.focus();
  secondCell.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true, composed: true })
  );
  await delay(0);
  let active = element.shadowRoot!.activeElement as HTMLElement;
  expect(
    active.dataset['rowPosition'],
    "a plain Home stays on the same row"
  ).to.equal("1");
  expect(active.dataset['columnPosition']).to.equal("0");

  active.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true, composed: true })
  );
  await delay(0);
  active = element.shadowRoot!.activeElement as HTMLElement;
  expect(
    active.dataset['rowPosition'],
    "a plain End stays on the same row"
  ).to.equal("1");
  expect(active.dataset['columnPosition']).to.equal("2");
});

it("resizes a column left by keyboard from its separator", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      resizable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const before = element.getState().widths?.["name"];
  const resized = oneEvent(element, "lr-column-resize");
  header(element, "name").querySelector<HTMLElement>('[part="resize-handle"]')!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
      composed: true,
    })
  );
  const { detail } = await resized;
  expect(detail.width, "ArrowLeft on the separator narrows the column").to.be.lessThan(
    before ?? detail.width + 1
  );
});

it("treats pinning's 'start'/'end' spelling as an alias of the RTL-relative 'left'/'right' spelling", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="Pin aliases"
      pinnable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  element.pinColumn("name", "start");
  element.pinColumn("score", "end");
  await element.updateComplete;

  // getColumnPin() echoes back exactly what was set -- 'start'/'end' round-trip unchanged, just
  // like 'left'/'right' already do.
  expect(element.getColumnPin("name")).to.equal("start");
  expect(element.getColumnPin("score")).to.equal("end");

  // ...but rendering normalizes 'start' onto the same edge as the existing 'left' spelling, and
  // 'end' onto the same edge as 'right' -- both attributes and layout stay driven by the existing
  // 'left'/'right'-keyed CSS.
  const nameHeader = header(element, "name");
  const scoreHeader = header(element, "score");
  expect(nameHeader.dataset['pin']).to.equal("left");
  expect(scoreHeader.dataset['pin']).to.equal("right");
  expect(getComputedStyle(nameHeader).position).to.equal("sticky");
  expect(getComputedStyle(scoreHeader).position).to.equal("sticky");

  // A 'start'-pinned column sorts to the front exactly like a 'left'-pinned one would -- 'score' is
  // declared last but jumps ahead of the unpinned 'team' column once pinned 'start'.
  const ids = [
    ...element.shadowRoot!.querySelectorAll<HTMLElement>('[part~="header-cell"]'),
  ].map((cell) => cell.dataset['columnId']);
  expect(ids[0]).to.equal("name");
  expect(ids.at(-1)).to.equal("score");
});

it('keys a "left"-pinned column to inset-inline-start, which resolves to the physical right edge under dir="rtl" -- "left" is RTL-relative, not physical', async () => {
  const ltr = await dataGrid(html`
    <lr-data-grid
      label="LTR pin"
      pinnable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  ltr.pinColumn("name", "left");
  await ltr.updateComplete;
  const ltrCell = header(ltr, "name");
  expect(getComputedStyle(ltrCell).left).to.not.equal("auto");
  expect(getComputedStyle(ltrCell).right).to.equal("auto");

  const rtl = await dataGrid(html`
    <lr-data-grid
      dir="rtl"
      label="RTL pin"
      pinnable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  rtl.pinColumn("name", "left");
  await rtl.updateComplete;
  const rtlCell = header(rtl, "name");
  expect(getComputedStyle(rtlCell).right).to.not.equal("auto");
  expect(getComputedStyle(rtlCell).left).to.equal("auto");

  // 'start' is a spelling alias for the same RTL-relative edge -- identical resolved physical side
  // as 'left' under the same direction.
  rtl.pinColumn("name", "start");
  await rtl.updateComplete;
  expect(getComputedStyle(rtlCell).right).to.not.equal("auto");
  expect(getComputedStyle(rtlCell).left).to.equal("auto");
});

it("mirrors the pager first/previous/next/last icons under dir=\"rtl\" via chevronIcon(), not a static glyph", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="Pager glyphs"
      paginate
      page-size="1"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const firstIcon = element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
    '[part="first-icon"]'
  ) as HTMLElement;
  const previousIcon = element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
    '[part="previous-icon"]'
  ) as HTMLElement;
  const nextIcon = element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
    '[part="next-icon"]'
  ) as HTMLElement;
  const lastIcon = element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
    '[part="last-icon"]'
  ) as HTMLElement;

  // Every glyph is a real chevronIcon() SVG now, not literal «/‹/›/» text.
  expect(firstIcon.querySelectorAll("svg").length).to.equal(2);
  expect(lastIcon.querySelectorAll("svg").length).to.equal(2);
  expect(previousIcon.querySelectorAll("svg").length).to.equal(1);
  expect(nextIcon.querySelectorAll("svg").length).to.equal(1);
  expect(firstIcon.textContent?.trim()).to.equal("");
  expect(previousIcon.textContent?.trim()).to.equal("");

  // first/previous mirror each other, next/last mirror each other, and the two pairs are rotated
  // opposite of one another in LTR.
  const firstTransform = getComputedStyle(firstIcon).transform;
  const previousTransform = getComputedStyle(previousIcon).transform;
  const nextTransform = getComputedStyle(nextIcon).transform;
  const lastTransform = getComputedStyle(lastIcon).transform;
  expect(firstTransform).to.equal(previousTransform);
  expect(nextTransform).to.equal(lastTransform);
  expect(firstTransform).to.not.equal(nextTransform);

  const rtl = await dataGrid(html`
    <lr-data-grid
      dir="rtl"
      label="Pager glyphs RTL"
      paginate
      page-size="1"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const rtlFirstIcon = rtl.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
    '[part="first-icon"]'
  ) as HTMLElement;
  const rtlNextIcon = rtl.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector(
    '[part="next-icon"]'
  ) as HTMLElement;

  // Under RTL the two pairs swap rotations relative to their LTR selves.
  expect(getComputedStyle(rtlFirstIcon).transform).to.equal(nextTransform);
  expect(getComputedStyle(rtlNextIcon).transform).to.equal(firstTransform);
});

it("keys the narrow-toolbar layout to the container's max-inline-size, not physical max-width", async () => {
  const narrowWrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 300px">
      <lr-data-grid
        label="Narrow"
        with-search
        .columns=${columns}
        .data=${rows}
      ></lr-data-grid>
    </div>
  `);
  const narrow = narrowWrapper.querySelector(
    "lr-data-grid"
  ) as unknown as LyraDataGrid<Person>;
  await narrow.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const narrowToolbar = narrow.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  const narrowSearch = narrow.shadowRoot!.querySelector(
    '[part="search"]'
  ) as HTMLElement;
  expect(getComputedStyle(narrowToolbar).flexDirection).to.equal("column");
  expect(getComputedStyle(narrowSearch).inlineSize).to.not.equal("auto");
  expect(
    getComputedStyle(narrowSearch).flexBasis,
    "the wide-layout inline-size basis must not become a 12rem block-size in column flow"
  ).to.equal("auto");

  const wideWrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 600px">
      <lr-data-grid
        label="Wide"
        with-search
        .columns=${columns}
        .data=${rows}
      ></lr-data-grid>
    </div>
  `);
  const wide = wideWrapper.querySelector("lr-data-grid") as unknown as LyraDataGrid<Person>;
  await wide.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const wideToolbar = wide.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  expect(getComputedStyle(wideToolbar).flexDirection).to.not.equal("column");
});

it("defers Escape to a genuinely topmost overlay instead of always closing the per-column menu", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      with-column-menu
      pinnable
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const trigger = header(element, "name").querySelector<HTMLButtonElement>(
    '[part="column-menu-button"]'
  )!;
  trigger.click();
  await element.updateComplete;

  const group = header(element, "name").querySelector<HTMLElement>(
    '[part="column-menu"] [role="group"]'
  )!;
  const action = group.querySelector<HTMLButtonElement>("button")!;
  action.focus();

  // A second nonmodal overlay opens on top of the still-open column menu without stealing
  // keyboard focus away from it -- the shared stack, not DOM focus location, decides who owns
  // Escape.
  const outerPanel = document.createElement("div");
  outerPanel.tabIndex = -1;
  document.body.append(outerPanel);
  const dismissed: string[] = [];
  const outerHandle = activateNonmodalOverlay({
    host: outerPanel,
    panel: () => outerPanel,
    onEscape: () => dismissed.push("outer"),
  });

  try {
    await sendKeys({ press: "Escape" });
    await element.updateComplete;

    expect(dismissed, "the truly topmost overlay's Escape handler runs").to.deep.equal([
      "outer",
    ]);
    expect(
      header(element, "name").querySelector('[role="group"]') === null,
      "the non-topmost per-column menu stays open"
    ).to.be.false;
  } finally {
    outerHandle.deactivate({ restoreFocus: false });
    outerPanel.remove();
  }
});

it("exposes a complete keyboard-adjustable separator and normalizes inverted width bounds", async () => {
  const boundedColumns: DataGridColumn<Person>[] = [
    { field: "name", label: "Name", minWidth: 200, maxWidth: 100 },
  ];
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      resizable
      .columns=${boundedColumns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const handle = element.shadowRoot!.querySelector<HTMLElement>(
    '[part="resize-handle"]'
  )!;
  expect(handle.tabIndex).to.equal(0);
  expect(handle.getAttribute("aria-valuemin")).to.equal("200");
  expect(handle.getAttribute("aria-valuemax")).to.equal("200");
  expect(handle.getAttribute("aria-valuenow")).to.equal("200");
  expect(
    element.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!.style
      .getPropertyValue("--data-grid-columns")
  ).to.contain("minmax(200px, 200px)");

  const resized = oneEvent(element, "lr-column-resize");
  handle.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  const event = await resized;
  expect(event.detail).to.deep.equal({
    columnId: "name",
    columnKey: "name",
    width: 200,
    finished: true,
  });
  expect(Object.isFrozen(event.detail)).to.equal(true);
  await expect(element).to.be.accessible();
});

it("allows a drop by preventing default on dragover only while both the dragged and hovered columns remain movable", async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" reorderable .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const nameHeader = element.shadowRoot!.querySelector<HTMLElement>(
    '[data-column-id="name"]'
  )!;
  const teamHeader = element.shadowRoot!.querySelector<HTMLElement>(
    '[data-column-id="team"]'
  )!;
  const dataTransfer = new DataTransfer();
  nameHeader.dispatchEvent(
    new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer })
  );
  const over = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer });
  teamHeader.dispatchEvent(over);
  expect(over.defaultPrevented).to.equal(true);

  nameHeader.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
  const overAfterEnd = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer });
  teamHeader.dispatchEvent(overAfterEnd);
  expect(overAfterEnd.defaultPrevented, "no active drag session left to allow a drop").to.equal(false);
});

it("gives the page-size control a distinct localized purpose and represents an unlisted current size", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      paginate
      page-size="7"
      .strings=${{ dataGridRowsPerPage: "Visible rows per page" }}
      .pageSizeOptions=${[10, 20]}
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const select = element.shadowRoot!.querySelector<HTMLSelectElement>(
    '[part="page-size"]'
  )!;
  expect(select.getAttribute("aria-label")).to.equal("Visible rows per page");
  expect(select.value).to.equal("7");
  expect([...select.options].map((option) => option.value)).to.deep.equal([
    "7",
    "10",
    "20",
  ]);
});

it("uses one effective page across synchronous rows, state, and pager rendering", async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="People"
      paginate
      page-size="1"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  element.page = 999;
  expect(element.getVisibleRows().map((row) => row.id)).to.deep.equal([3]);
  expect(element.getState().page).to.equal(3);
  await element.updateComplete;
  expect(
    element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector('[part~="page-current"]')?.textContent?.trim()
  ).to.equal("3");
});

it('uses the separate row, control, sortable-header, and page-size interaction tokens live', async () => {
  await expectInteractionTokens(
    '--transition-duration: 0s; --row-hover-background: rgb(1, 2, 3); --lr-data-grid-row-active-bg: rgb(4, 5, 6); --lr-data-grid-control-hover-bg: rgb(7, 8, 9); --lr-data-grid-control-active-bg: rgb(10, 11, 12); --lr-data-grid-sortable-header-hover-bg: rgb(13, 14, 15); --lr-data-grid-sortable-header-active-bg: rgb(16, 17, 18); --lr-data-grid-page-size-active-bg: rgb(19, 20, 21)'
  );
});

it('ignores all retired -background interaction tokens', async () => {
  await expectInteractionTokens(
    '--transition-duration: 0s; --row-hover-background: rgb(1, 2, 3); --lr-data-grid-row-active-background: rgb(4, 5, 6); --lr-data-grid-control-hover-background: rgb(7, 8, 9); --lr-data-grid-control-active-background: rgb(10, 11, 12); --lr-data-grid-sortable-header-hover-background: rgb(13, 14, 15); --lr-data-grid-sortable-header-active-background: rgb(16, 17, 18); --lr-data-grid-page-size-active-background: rgb(19, 20, 21)', true
  );
});

it('uses the active mix for a pressed page-size selector', async () => {
  const element = await dataGrid(html`
    <lr-data-grid
      label="Page-size active fallback"
      paginate
      style="--transition-duration: 0s; --accent-color: rgb(200, 0, 0); --lr-color-mix-hover: 10%; --lr-color-mix-active: 60%"
      .columns=${columns}
      .data=${rows}
    ></lr-data-grid>
  `);
  const pageSize = element.shadowRoot!.querySelector<HTMLElement>(
    '[part="page-size"]'
  )!;
  const expected = document.createElement('div');
  expected.style.background =
    'color-mix(in srgb, var(--accent-color) var(--lr-color-mix-active), transparent)';
  element.shadowRoot!.append(expected);

  try {
    await hoverUntilMatched(pageSize, 'the page-size control never registered :hover');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () =>
        getComputedStyle(pageSize).backgroundColor ===
        getComputedStyle(expected).backgroundColor,
      'the page-size control never reached its active color'
    );
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
    expected.remove();
  }
});

describe("explicitly empty host aria-label", () => {
  it("keeps the grid explicitly unnamed instead of falling back to the label property", async () => {
    const explicit = await dataGrid(
      html`<lr-data-grid label="People" aria-label=""></lr-data-grid>`
    );
    const table = explicit.shadowRoot!.querySelector('[part="table"]')!;
    expect(table.hasAttribute("aria-label")).to.equal(true);
    expect(table.getAttribute("aria-label")).to.equal("");

    const omitted = await dataGrid();
    expect(
      omitted.shadowRoot!.querySelector('[part="table"]')!.getAttribute("aria-label")
    ).to.equal("People");
  });
});

it("warns once per page about a grid with no accessible name, and not about a named one", async () => {
  const named = await captureDevWarnings(async () => {
    await dataGrid(html`<lr-data-grid label="People"></lr-data-grid>`);
    await dataGrid(html`<lr-data-grid aria-label="People"></lr-data-grid>`);
    await dataGrid(html`<lr-data-grid aria-label=""></lr-data-grid>`);
  });
  expect(named).to.deep.equal([]);
  const unnamed = await captureDevWarnings(async () => {
    await dataGrid(html`<lr-data-grid></lr-data-grid>`);
    await dataGrid(html`<lr-data-grid></lr-data-grid>`);
  });
  expect(unnamed).to.have.lengthOf(1);
  expect(unnamed[0]).to.include("no accessible name");
});

it("leaves Alt+Arrow on a resizable header to the browser instead of resizing", async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" resizable .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  let resizes = 0;
  element.addEventListener("lr-column-resize", () => {
    resizes += 1;
  });
  const event = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    altKey: true,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  header(element, "name").dispatchEvent(event);
  await element.updateComplete;
  expect(resizes).to.equal(0);
  expect(event.defaultPrevented).to.equal(false);
});

it('keeps the applied numbered page visibly distinct when focus and pointer are elsewhere', async () => {
  const element = await dataGrid(html`
    <lr-data-grid label="People" paginate page-size="1"
      style="--transition-duration: 0ms"
      .columns=${columns} .data=${rows}
    ></lr-data-grid>
  `);
  const root = element.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!;
  const initial = root.querySelector<HTMLButtonElement>('[part~="page-current"]')!;
  const next = root.querySelector<HTMLButtonElement>('[part~="page"][aria-current="false"]')!;
  expect(getComputedStyle(initial).backgroundColor).not.to.equal(getComputedStyle(next).backgroundColor);
  next.click();
  await element.updateComplete;
  const current = root.querySelector<HTMLButtonElement>('[part~="page-current"]')!;
  const inactive = root.querySelector<HTMLButtonElement>('[part~="page"][aria-current="false"]')!;
  expect(current.getAttribute('aria-current')).to.equal('page');
  expect(current.textContent?.trim()).to.equal('2');
  expect(getComputedStyle(current).backgroundColor).not.to.equal(getComputedStyle(inactive).backgroundColor);
  expect(getComputedStyle(current).fontWeight).not.to.equal(getComputedStyle(inactive).fontWeight);
});

it('keeps keyboard focus on an enabled pager control at endpoints and on a chosen number', async () => {
  const grid = await dataGrid(html`
    <lr-data-grid label="People" paginate page-size="1" .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const root = grid.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!;
  const button = (part: string) => root.querySelector<HTMLButtonElement>(`[part~="${part}"]`)!;
  await focusByKeyboard(button('last-button'));
  await sendKeys({ press: 'Enter' });
  await grid.updateComplete;
  expect(button('last-button').disabled).to.equal(true);
  expect(root.activeElement === button('page-current')).to.equal(true);
  await focusByKeyboard(button('first-button'));
  await sendKeys({ press: 'Enter' });
  await grid.updateComplete;
  expect(button('first-button').disabled).to.equal(true);
  expect(root.activeElement === button('page-current')).to.equal(true);
  const second = root.querySelectorAll<HTMLButtonElement>('[part~="page"]')[1]!;
  await focusByKeyboard(second);
  await sendKeys({ press: 'Enter' });
  await grid.updateComplete;
  expect(button('page-current').textContent?.trim()).to.equal('2');
  expect(root.activeElement === button('page-current')).to.equal(true);
});

it('preserves focus moved outside the pager by an lr-page-change listener', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-data-grid label="People" paginate page-size="1" .columns=${columns} .data=${rows}></lr-data-grid>
      <button type="button">Outside</button>
    </div>
  `);
  const grid = wrapper.querySelector<LyraDataGrid<Person>>('lr-data-grid')!;
  await grid.updateComplete;
  const outside = wrapper.querySelector('button')!;
  await focusByKeyboard(grid.shadowRoot!.querySelector('lr-pagination')!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="last-button"]')!);
  // The consumer deliberately assigns focus synchronously during the page change event.
  grid.addEventListener('lr-page-change', () => outside.focus(), { once: true });
  await sendKeys({ press: 'Enter' });
  await grid.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
});

it('keeps the focus destination chosen by a search-clear listener', async () => {
  const element = await dataGrid(html`
    <lr-data-grid with-search .query=${'ada'} label="People" .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const other = document.createElement('button');
  element.after(other);
  try {
    element.addEventListener('lr-search-change', () => other.focus(), { once: true });
    element.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!.click();
    await element.updateComplete;
    expect(document.activeElement === other).to.equal(true);
  } finally {
    other.remove();
  }
});

describe('data-grid header pointer origins and internal events', () => {
  const sortableColumns: DataGridColumn<Person>[] = [
    { field: 'name', label: 'Name', sortable: true },
    { field: 'team', label: 'Team', filterable: true, sortable: true },
    { field: 'score', label: 'Score', sortable: true },
  ];

  it('emits no resize events for a stationary or non-primary press on the resize handle', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" resizable .columns=${columns} .data=${rows}></lr-data-grid>`);
    const handle = header(element, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!;
    const seen: string[] = [];
    for (const type of ['lr-column-resize-request', 'lr-column-resize'])
      element.addEventListener(type, () => seen.push(type));
    handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 901, clientX: 100, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 901, clientX: 100 }));
    handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    await element.updateComplete;
    const secondary = new PointerEvent('pointerdown', { pointerId: 902, button: 2, clientX: 100, bubbles: true, composed: true, cancelable: true });
    handle.dispatchEvent(secondary);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 902, clientX: 160 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 902, clientX: 160 }));
    await element.updateComplete;
    expect(seen).to.deep.equal([]);
    expect(secondary.defaultPrevented).to.equal(false);
  });

  it('neither starts nor previews a resize from a pointer position that cannot be measured', async () => {
    const at = (type: string, clientX: number): PointerEvent =>
      Object.defineProperty(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 903 }), 'clientX', { value: clientX });
    for (const lost of [Number.NaN, Infinity]) {
      for (const [downX, moveX] of [[lost, 150], [100, lost]] as const) {
        const element = await dataGrid(html`<lr-data-grid label="People" resizable .columns=${columns} .data=${rows}></lr-data-grid>`);
        const handle = header(element, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!;
        const seen: string[] = [];
        for (const type of ['lr-column-resize-request', 'lr-column-resize'])
          element.addEventListener(type, () => seen.push(type));
        handle.dispatchEvent(at('pointerdown', downX));
        await element.updateComplete;
        expect(handle.hasAttribute('data-resizing')).to.equal(Number.isFinite(downX));
        window.dispatchEvent(at('pointermove', moveX));
        window.dispatchEvent(at('pointerup', moveX));
        await element.updateComplete;
        expect(seen).to.deep.equal([]);
      }
    }
  });

  it('does not sort from clicks inside the open filter panel and refuses drags that start in it', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" reorderable .columns=${sortableColumns} .data=${rows}></lr-data-grid>
    `);
    header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
    await element.updateComplete;
    const panel = header(element, 'team').querySelector<HTMLElement>('[part="filter-panel"]')!;
    let sortRequests = 0;
    element.addEventListener('lr-sort-request', () => { sortRequests += 1; });
    panel.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(sortRequests).to.equal(0);
    expect(element.sort.length).to.equal(0);
    const input = panel.querySelector('input')!;
    const drag = new DragEvent('dragstart', { bubbles: true, composed: true, cancelable: true, dataTransfer: new DataTransfer() });
    input.dispatchEvent(drag);
    expect(drag.defaultPrevented).to.equal(true);
    // The header itself still sorts on a plain click.
    header(element, 'team').querySelector('span')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(sortRequests).to.equal(1);
  });

  it('keeps the search, filter, and editor input events inside the grid', async () => {
    const editColumns: DataGridColumn<Person>[] = [
      { field: 'name', label: 'Name' },
      { field: 'team', label: 'Team', filterable: true },
    ];
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" with-search editable .columns=${editColumns} .data=${rows}></lr-data-grid>
    `);
    let leaked = 0;
    const count = (): void => { leaked += 1; };
    element.addEventListener('input', count);
    try {
      const search = element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
      search.value = 'a';
      search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
      await element.updateComplete;
      const filter = element.shadowRoot!.querySelector<HTMLInputElement>('[part="filter-panel"] input')!;
      filter.value = 'R';
      filter.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      element.query = '';
      element.filters = [];
      await element.updateComplete;
      expect(element.startEditing(1, 'name')).to.equal(true);
      await element.updateComplete;
      const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
      editor.value = 'Ana';
      editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await element.updateComplete;
      expect(leaked).to.equal(0);
      expect(element.query).to.equal('');
    } finally {
      element.removeEventListener('input', count);
    }
  });

  it('keeps the input events of its selection, visibility and page-size controls inside the grid', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" selectable="multiple" paginate group-by="team" with-column-menu
        .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    element.expandAllRows();
    await element.updateComplete;
    header(element, 'score').querySelector<HTMLButtonElement>('[part="column-menu-button"]')!.click();
    await element.updateComplete;
    const leaked: string[] = [];
    let current = '';
    element.addEventListener('input', () => leaked.push(current));
    const controls: Record<string, string> = {
      'select all': '[part="select-all-checkbox"]',
      row: '[role="row"]:has([part="cell"]) input[aria-labelledby*=" row-"]',
      group: 'input[aria-labelledby*=" group-"]',
      'page size': '[part="page-size"]',
      visibility: '[data-column-visibility] input',
    };
    for (const [name, selector] of Object.entries(controls)) {
      const control = element.shadowRoot!.querySelector<HTMLInputElement>(selector);
      expect(control !== null, `${name} rendered`).to.equal(true);
      current = name;
      control!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);

    current = 'native click';
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="select-all-checkbox"]')!.click();
    await element.updateComplete;
    expect(leaked).to.deep.equal([]);
    expect(element.selectedRowKeys.length).to.equal(3);
  });

  it('keeps the open filter panel mounted when a wide grid scrolls its column away', async () => {
    const wide: DataGridColumn<Record<string, number>>[] = Array.from({ length: 60 }, (_, index) => ({
      field: `c${index}`,
      label: `C${index}`,
      filterable: index === 5,
      width: 100,
    }));
    const data = [Object.fromEntries(wide.map((column, index) => [column.field as string, index]))];
    const element = await dataGrid<Record<string, number>>(html`
      <lr-data-grid label="Wide" .columns=${wide} .data=${data}></lr-data-grid>
    `);
    header(element, 'c5').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
    await element.updateComplete;
    (element as unknown as { bodyScrollInlineOffset: number }).bodyScrollInlineOffset = 4000;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelectorAll('[role="columnheader"][data-column-id="c5"] [part="filter-panel"]').length).to.equal(1);
  });

  it('leaves focus where a filter-change listener moved it when the filter is cleared', async () => {
    const wrapper = (await fixture(html`
      <div>
        <lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>
        <button type="button">Outside</button>
      </div>
    `)) as HTMLElement;
    const element = wrapper.querySelector('lr-data-grid') as unknown as LyraDataGrid<Person>;
    const outside = wrapper.querySelector('button')!;
    await element.updateComplete;
    header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
    await element.updateComplete;
    const filter = element.shadowRoot!.querySelector<HTMLInputElement>('[part="filter-panel"] input')!;
    filter.value = 'R';
    filter.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    element.addEventListener('lr-filter-change', () => outside.focus());
    const clear = element.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-panel-clear"]')!;
    clear.focus();
    clear.click();
    await element.updateComplete;
    expect(element.filters.length).to.equal(0);
    expect(document.activeElement === outside).to.equal(true);
  });

  it('ignores cell events raised inside a nested grid', async () => {
    const inner = document.createElement('lr-data-grid') as unknown as LyraDataGrid<Person>;
    inner.label = 'Inner';
    inner.columns = columns;
    inner.data = rows;
    const nestedColumns: DataGridColumn<Person>[] = [
      { field: 'name', label: 'Name', formatter: (_value, row) => (row.id === 1 ? inner : row.name) },
      { field: 'team', label: 'Team' },
    ];
    const element = await dataGrid(html`
      <lr-data-grid label="Outer" row-key="id" .columns=${nestedColumns} .data=${rows}></lr-data-grid>
    `);
    await inner.updateComplete;
    let outerClicks = 0;
    let outerMenus = 0;
    // The inner grid's own events retarget to the outer host too; only those dispatched on it count.
    element.addEventListener('lr-cell-click', (event) => { if (event.composedPath()[0] === element) outerClicks += 1; });
    element.addEventListener('lr-cell-contextmenu', (event) => { if (event.composedPath()[0] === element) outerMenus += 1; });
    const innerCell = inner.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="1"][data-column-position="1"]')!;
    innerCell.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    innerCell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
    innerCell.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(outerClicks).to.equal(0);
    expect(outerMenus).to.equal(0);
    const roving = element.shadowRoot!.querySelectorAll('[role="gridcell"][tabindex="0"][data-row-position="1"]');
    expect(roving.length).to.equal(0);
  });

  it('clears filter and column-menu panels whose column is hidden or whose menu is turned off', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" with-column-menu .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
    await element.updateComplete;
    element.toggleColumn('team', false);
    await element.updateComplete;
    element.toggleColumn('team', true);
    await element.updateComplete;
    expect(element.shadowRoot!.querySelectorAll('[part="filter-panel"]').length, 'filter panel stays dismissed').to.equal(0);

    header(element, 'name').querySelector<HTMLButtonElement>('[part="column-menu-button"]')!.click();
    await element.updateComplete;
    element.withColumnMenu = false;
    await element.updateComplete;
    element.withColumnMenu = true;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelectorAll('[part="column-menu"] [role="group"]').length, 'column menu stays dismissed').to.equal(0);

    header(element, 'score').querySelector<HTMLButtonElement>('[part="column-menu-button"]')!.click();
    await element.updateComplete;
    const visibility = header(element, 'score').querySelector<HTMLInputElement>('[data-column-visibility] input')!;
    visibility.focus();
    visibility.click();
    await element.updateComplete;
    await element.updateComplete;
    const active = element.shadowRoot!.activeElement;
    expect(active?.getAttribute('role')).to.equal('columnheader');
  });

  it('positions the columns menu with the fixed strategy so the grid frame cannot clip it', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" with-columns-menu .columns=${columns} .data=${[]}></lr-data-grid>
    `);
    const menu = element.shadowRoot!.querySelector('[part="columns-menu"]') as HTMLElement & { positioningStrategy?: string };
    expect(menu.positioningStrategy).to.equal('fixed');
  });
});

describe('data-grid control styling and sizing cost', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('keeps the retry button on its own hover fill and the grid on the reduced-motion duration', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--_lr-motion-duration: 0.001ms">
        <lr-data-grid label="People"
          style="--transition-duration: 500ms; --lr-color-brand-quiet: rgb(1, 2, 3); --lr-data-grid-control-hover-bg: rgb(7, 8, 9)"
          .columns=${columns} .data=${rows}></lr-data-grid>
      </div>
    `);
    const element = wrapper.querySelector('lr-data-grid') as unknown as LyraDataGrid<Person>;
    await element.updateComplete;
    const row = element.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
    expect(parseFloat(getComputedStyle(row).transitionDuration.split(',')[0]!)).to.be.below(0.001);
    element.error = true;
    await element.updateComplete;
    const retry = element.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]')!;
    await hoverUntilMatched(retry, 'the retry button never registered :hover');
    await waitUntil(() => getComputedStyle(retry).backgroundColor === 'rgb(1, 2, 3)', 'retry hover keeps its own fill');
  });

  it('styles the column filter input like the search field, with a hit-area floor and hover fill', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People"
        style="--transition-duration: 0s; --lr-icon-button-size: 44px; --lr-data-grid-control-hover-bg: rgb(7, 8, 9)"
        .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
    await element.updateComplete;
    const input = element.shadowRoot!.querySelector<HTMLInputElement>('[part="filter-panel"] input')!;
    expect(input.getBoundingClientRect().height).to.be.at.least(43.5);
    await hoverUntilMatched(input, 'the filter input never registered :hover');
    await waitUntil(() => getComputedStyle(input).backgroundColor === 'rgb(7, 8, 9)', 'filter input hover fill');
  });

  it('auto-sizes every column from one scan and one width commit', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
    const root = element.shadowRoot!;
    const original = root.querySelectorAll;
    let scans = 0;
    root.querySelectorAll = function (this: ShadowRoot, selector: string) {
      scans += 1;
      return original.call(this, selector);
    } as typeof root.querySelectorAll;
    let commits = 0;
    try {
      const updates = element.requestUpdate.bind(element);
      element.requestUpdate = ((name?: PropertyKey, old?: unknown) => {
        if (name === 'columnWidths') commits += 1;
        updates(name, old);
      }) as typeof element.requestUpdate;
      element.autoSizeColumns();
      expect(scans).to.equal(1);
      expect(commits).to.be.at.most(1);
      expect(Object.keys(element.getState().widths ?? {}).sort()).to.deep.equal(['name', 'score', 'team']);
      scans = 0;
      element.autoSizeColumn('missing');
      expect(scans).to.equal(1);
    } finally {
      Reflect.deleteProperty(root, 'querySelectorAll');
      Reflect.deleteProperty(element, 'requestUpdate');
    }
  });
});
