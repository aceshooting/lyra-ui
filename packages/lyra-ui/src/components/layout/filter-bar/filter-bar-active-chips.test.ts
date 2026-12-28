import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-checkbox.js';
import '../../lr-time-range.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition, LyraFilterBarInputDetail } from '../../lr-filter-bar.js';
import { basicFilters, control, effectiveLocaleOf } from '../../../../test/filter-bar-fixtures.js';

expectLocaleFallback('de', ['chooseDate', 'datePickerTitleDescription', 'filterBarActiveFilters', 'filterBarReset', 'nextMonth', 'noMatches', 'openCalendar', 'previousMonth', 'removeWithContext', 'retrievalFilterChipLabel', 'selectValueMissing']);

expectLocaleFallback('fr', ['filterBarActiveFilters', 'filterBarReset', 'removeWithContext', 'retrievalFilterChipLabel']);

describe("lr-input (filter edits)", () => {
  it("emits lr-input with the full value object and the changed filterId on a select commit", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const select = control(el, "status") as HTMLElement & { value: string };

    const promise = oneEvent(el, "lr-input");
    select.value = "open";
    select.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.filterId).to.equal("status");
    expect(ev.detail.value).to.deep.equal({ status: "open" });
    expect(el.value).to.deep.equal({ status: "open" });
  });

  it("emits lr-input with a string array for a multiple combobox commit", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const combo = control(el, "tags") as HTMLElement & { value: string[] };

    const promise = oneEvent(el, "lr-input");
    combo.value = ["urgent"];
    combo.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.filterId).to.equal("tags");
    expect(ev.detail.value['tags']).to.deep.equal(["urgent"]);
  });

  it("emits lr-input on a committed date-range change, carrying the ISO range string", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const dateRange = control(el, "range") as HTMLElement & { value: string };

    const promise = oneEvent(el, "lr-input");
    dateRange.value = "2026-01-01/2026-01-31";
    dateRange.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.value['range']).to.equal("2026-01-01/2026-01-31");
  });

  for (const [filterId, expectedValue] of [
    ["status", "open"],
    ["tags", ["urgent"]],
  ] as const) {
    it(`keeps ${filterId}'s child aliases inside while retaining native input/change`, async () => {
      const el = (await fixture(
        html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
      )) as LyraFilterBar;
      const composed = control(el, filterId) as HTMLElement & {
        open: boolean;
        updateComplete: Promise<unknown>;
      };
      composed.open = true;
      await composed.updateComplete;

      const filterInputs: LyraFilterBarInputDetail[] = [];
      let childChanges = 0;
      let nativeInputs = 0;
      let nativeChanges = 0;
      el.addEventListener("lr-input", (event) => {
        filterInputs.push((event as CustomEvent<LyraFilterBarInputDetail>).detail);
      });
      el.addEventListener("lr-change", () => {
        childChanges += 1;
      });
      el.addEventListener("input", () => {
        nativeInputs += 1;
      });
      el.addEventListener("change", () => {
        nativeChanges += 1;
      });

      (composed.shadowRoot!.querySelector('[part="option"]') as HTMLElement).click();
      await el.updateComplete;

      expect(filterInputs.length).to.equal(1);
      expect(filterInputs[0]!.filterId).to.equal(filterId);
      expect(filterInputs[0]!.value[filterId]).to.deep.equal(expectedValue);
      expect(childChanges).to.equal(0);
      expect(nativeInputs).to.equal(1);
      expect(nativeChanges).to.equal(1);
    });
  }

  it("keeps the relayed focus and blur of its controls inside", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    let leaked = 0;
    for (const name of ["focus", "blur"]) el.addEventListener(name, () => { leaked += 1; });
    for (const name of ["focus", "blur"]) {
      control(el, "status")!.dispatchEvent(new FocusEvent(name, { bubbles: true, composed: true }));
    }
    expect(leaked).to.equal(0);
  });

  it("never mutates value or emits while disabled, even from a directly-dispatched control change", async () => {
    const el = (await fixture(
      html`<lr-filter-bar disabled .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const select = control(el, "status") as HTMLElement & { value: string };
    let fired = false;
    el.addEventListener("lr-input", () => (fired = true));

    select.value = "open";
    select.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    await el.updateComplete;

    expect(fired).to.be.false;
    expect(el.value).to.deep.equal({});
  });
});

describe("active-filter chips", () => {
  it("renders no chip row and no active-filters group while nothing is set", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(el.shadowRoot!.querySelector('[part="active-filters"]') === null).to.be.true;
    expect(el.hasActiveFilters).to.be.false;
  });

  it('renders one removable chip per active filter, labeled "<label>: <display>"', async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "open", tags: ["urgent", "billing"] };
    await el.updateComplete;

    const chips = Array.from(
      el.shadowRoot!.querySelectorAll('[part="chip"]')
    ) as HTMLElement[];
    expect(chips.length).to.equal(2);
    expect(chips[0]!.textContent!.trim()).to.equal("Status: Open");
    expect(chips[1]!.textContent!.trim()).to.equal(
      `Tags: ${new Intl.ListFormat(effectiveLocaleOf(el), {
        style: "long",
        type: "conjunction",
      }).format(["Urgent", "Billing"])}`
    );
    expect(chips.every((c) => c.hasAttribute("removable"))).to.be.true;
    expect(el.hasActiveFilters).to.be.true;
  });

  it("falls back to the raw value for a chip whose value no longer matches a known option", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "archived" };
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    expect(chip.textContent!.trim()).to.equal("Status: archived");
  });

  it("locale-formats date and date-range chip values", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { created: "2026-02-01", range: "2026-01-01/2026-01-31" };
    await el.updateComplete;
    const chips = Array.from(
      el.shadowRoot!.querySelectorAll('[part="chip"]')
    ) as HTMLElement[];
    const formatter = new Intl.DateTimeFormat(effectiveLocaleOf(el), {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    expect(chips.map((c) => c.textContent!.trim())).to.deep.equal([
      `Created: ${formatter.format(new Date(Date.UTC(2026, 1, 1)))}`,
      `Active period: ${formatter.formatRange(
        new Date(Date.UTC(2026, 0, 1)),
        new Date(Date.UTC(2026, 0, 31))
      )}`,
    ]);
  });

  it("preserves impossible ISO dates and ranges verbatim instead of normalizing them", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = {
      created: "2026-02-31",
      range: "2026-01-01/2026-13-01",
    };
    await el.updateComplete;
    const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="chip"]')].map(
      (chip) => chip.textContent!.trim()
    );
    expect(labels).to.deep.equal([
      "Created: 2026-02-31",
      "Active period: 2026-01-01/2026-13-01",
    ]);
  });

  it("locale-formats valid four-digit years below 0100 without remapping them to the 1900s", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { created: "0001-02-03", range: "0099-01-01/0099-01-31" };
    await el.updateComplete;
    const date = (year: number, month: number, day: number): Date => {
      const result = new Date(0);
      result.setUTCHours(0, 0, 0, 0);
      result.setUTCFullYear(year, month - 1, day);
      return result;
    };
    const formatter = new Intl.DateTimeFormat(effectiveLocaleOf(el), {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="chip"]')].map(
      (chip) => chip.textContent!.trim()
    );
    expect(labels).to.deep.equal([
      `Created: ${formatter.format(date(1, 2, 3))}`,
      `Active period: ${formatter.formatRange(date(99, 1, 1), date(99, 1, 31))}`,
    ]);
  });

  it("uses the effective locale for list and date-range composition", async () => {
    const el = (await fixture(
      html`<lr-filter-bar lang="de" .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { tags: ["urgent", "billing"], range: "2026-01-01/2026-01-31" };
    await el.updateComplete;
    const chips = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="chip"]'),
    ];
    expect(chips[0]!.textContent).to.contain(
      new Intl.ListFormat(effectiveLocaleOf(el), {
        style: "long",
        type: "conjunction",
      }).format(["Urgent", "Billing"])
    );
    expect(chips[1]!.textContent).to.contain(
      new Intl.DateTimeFormat(effectiveLocaleOf(el), {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).formatRange(
        new Date(Date.UTC(2026, 0, 1)),
        new Date(Date.UTC(2026, 0, 31))
      )
    );
  });

  it("clears just the removed filter on lr-remove, leaving the others untouched, and emits lr-input", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "open", created: "2026-02-01" };
    await el.updateComplete;

    const statusChip = el.shadowRoot!.querySelectorAll(
      '[part="chip"]'
    )[0] as HTMLElement;
    const promise = oneEvent(el, "lr-input");
    statusChip.dispatchEvent(
      new CustomEvent("lr-remove", {
        bubbles: true,
        composed: true,
        detail: { value: "status" },
      })
    );
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.filterId).to.equal("status");
    expect(el.value).to.deep.equal({ created: "2026-02-01" });
  });

  it("does not leak the composed chip's lr-remove event past the host under its own name", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "open" };
    await el.updateComplete;

    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    let count = 0;
    el.addEventListener("lr-remove", () => count++);

    chip.dispatchEvent(
      new CustomEvent("lr-remove", {
        bubbles: true,
        composed: true,
        detail: {},
      })
    );
    await el.updateComplete;

    expect(count).to.equal(0);
  });

  it("omits a cleared multiple combobox filter from the sparse value", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { tags: ["urgent"] };
    await el.updateComplete;

    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    chip.dispatchEvent(
      new CustomEvent("lr-remove", {
        bubbles: true,
        composed: true,
        detail: {},
      })
    );
    await el.updateComplete;
    expect(Object.hasOwn(el.value, 'tags')).to.equal(false);
  });

  it("keeps focus on the nearest remaining chip, or its originating filter control, after focused removal", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "first",
        label: "First",
        type: "select",
        options: [{ value: "yes", label: "Yes" }],
      },
      {
        filterId: "middle",
        label: "Middle",
        type: "select",
        options: [{ value: "yes", label: "Yes" }],
      },
      {
        filterId: "last",
        label: "Last",
        type: "select",
        options: [{ value: "yes", label: "Yes" }],
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;

    const removeFocusedChip = async (filterId: string): Promise<void> => {
      const chip = el.shadowRoot!.querySelector(
        `[part="chip"][value="${filterId}"]`
      ) as HTMLElement & { updateComplete: Promise<unknown> };
      await chip.updateComplete;
      chip.focus();
      const remove = chip.shadowRoot!.querySelector(
        '[part="remove-button"]'
      ) as HTMLButtonElement;
      expect(chip.shadowRoot!.activeElement === remove).to.be.true;
      remove.click();
      await el.updateComplete;
    };

    el.value = { first: "yes", middle: "yes", last: "yes" };
    await el.updateComplete;

    await removeFocusedChip("first");
    expect(el.shadowRoot!.activeElement?.localName).to.equal("lr-chip");
    expect(el.shadowRoot!.activeElement?.getAttribute("value")).to.equal(
      "middle"
    );

    // Rebuild the original list so the middle/last cases independently exercise the focus repair.
    el.value = { first: "yes", middle: "yes", last: "yes" };
    await el.updateComplete;
    await removeFocusedChip("middle");
    expect(el.shadowRoot!.activeElement?.localName).to.equal("lr-chip");
    expect(el.shadowRoot!.activeElement?.getAttribute("value")).to.equal(
      "last"
    );

    el.value = { first: "yes", middle: "yes", last: "yes" };
    await el.updateComplete;
    await removeFocusedChip("last");
    expect(el.shadowRoot!.activeElement?.localName).to.equal("lr-chip");
    expect(el.shadowRoot!.activeElement?.getAttribute("value")).to.equal(
      "middle"
    );

    el.value = { first: "yes" };
    await el.updateComplete;
    await removeFocusedChip("first");
    const controlAfterSoleRemoval = control(el, "first") as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await controlAfterSoleRemoval.updateComplete;
    expect(el.shadowRoot!.activeElement === controlAfterSoleRemoval).to.be.true;
    expect(
      controlAfterSoleRemoval.shadowRoot!.activeElement?.localName
    ).to.equal("button");
  });

  it("supersedes an in-flight focus repair when a second removal starts before the first settles", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "first",
        label: "First",
        type: "select",
        options: [{ value: "yes", label: "Yes" }],
      },
      {
        filterId: "second",
        label: "Second",
        type: "select",
        options: [{ value: "yes", label: "Yes" }],
      },
      {
        filterId: "third",
        label: "Third",
        type: "select",
        options: [{ value: "yes", label: "Yes" }],
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { first: "yes", second: "yes", third: "yes" };
    await el.updateComplete;

    const chipFor = (filterId: string) =>
      el.shadowRoot!.querySelector(
        `[part="chip"][value="${filterId}"]`
      ) as HTMLElement & { updateComplete: Promise<unknown> };
    await Promise.all([chipFor("first").updateComplete, chipFor("second").updateComplete]);

    const focusAndRemove = (filterId: string): void => {
      const chip = chipFor(filterId);
      chip.focus();
      const remove = chip.shadowRoot!.querySelector(
        '[part="remove-button"]'
      ) as HTMLButtonElement;
      remove.click();
    };

    // Both removals fire synchronously, before either's `updateComplete`-chained focus repair
    // has a chance to run -- the second must win, and the first (now stale) must be a no-op.
    focusAndRemove("first");
    focusAndRemove("second");
    await el.updateComplete;
    await el.updateComplete;

    expect(el.value).to.deep.equal({ third: "yes" });
    expect(el.shadowRoot!.activeElement?.localName).to.equal("lr-chip");
    expect(el.shadowRoot!.activeElement?.getAttribute("value")).to.equal("third");
  });

  it("moves a sole custom-filter chip's focus to its rendered control after removal", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "custom",
        label: "Custom",
        type: "custom",
        custom: {
          adapter: { valueFromEvent: () => "", clearValue: "" },
          render: (context) => html`
            <input
              data-custom-filter-input
              ?disabled=${context.disabled}
              @focusout=${context.onFocusout}
            >
          `,
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { custom: "selected" };
    await el.updateComplete;

    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await chip.updateComplete;
    chip.focus();
    const remove = chip.shadowRoot!.querySelector(
      '[part="remove-button"]'
    ) as HTMLButtonElement;
    remove.click();
    await el.updateComplete;

    const customInput = control(el, "custom").querySelector(
      "[data-custom-filter-input]"
    ) as HTMLInputElement;
    expect(el.shadowRoot!.activeElement === customInput).to.be.true;
  });

  it("preserves a consumer focus move made by an lr-input listener after focused removal", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "status",
        label: "Status",
        type: "select",
        options: [{ value: "open", label: "Open" }],
      },
    ];
    const wrapper = await fixture(html`
      <div>
        <input id="consumer-focus-target">
        <lr-filter-bar .filters=${filters}></lr-filter-bar>
      </div>
    `);
    const el = wrapper.querySelector("lr-filter-bar") as LyraFilterBar;
    const consumerTarget = wrapper.querySelector(
      "#consumer-focus-target"
    ) as HTMLInputElement;
    el.value = { status: "open" };
    await el.updateComplete;
    el.addEventListener("lr-input", (event) => {
      if (
        (event as CustomEvent<LyraFilterBarInputDetail>).detail.filterId ===
        "status"
      ) {
        consumerTarget.focus();
      }
    });

    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await chip.updateComplete;
    chip.focus();
    const remove = chip.shadowRoot!.querySelector(
      '[part="remove-button"]'
    ) as HTMLButtonElement;
    remove.click();
    await el.updateComplete;

    expect(el.ownerDocument.activeElement?.id).to.equal(
      "consumer-focus-target"
    );
  });
});

describe('activeFiltersDisplay', () => {
  const chipTexts = (el: LyraFilterBar): string[] =>
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="chip"]')].map((chip) =>
      chip.textContent!.trim()
    );
  // Never assert `el.shadowRoot!.querySelector(...)` directly against `.to.equal(null)`: a DOM
  // node as chai's `actual` on a FAILING assertion hangs the whole test file (see testing.md).
  // Comparing the boolean `=== null` result instead keeps `actual` a primitive either way.
  const hasActiveFiltersRow = (el: LyraFilterBar): boolean =>
    el.shadowRoot!.querySelector('[part="active-filters"]') !== null;

  it('defaults to "all", reproducing pre-existing behavior exactly (unset-regression)', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        { filterId: 'status', label: 'Status', type: 'select', defaultValue: 'open', options: [
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ] },
      ] as LyraFilterBarFilterDefinition[]}
      .value=${{ status: 'open' }}
    ></lr-filter-bar>`);

    expect(el.activeFiltersDisplay).to.equal('all');
    // Explicitly AT its own declared defaultValue -- 'all' still shows it, matching this
    // component's only behavior before this property existed.
    expect(chipTexts(el)).to.deep.equal(['Status: Open']);
  });

  it('"changed" hides a filter sitting at its own defaultValue, and shows one that has moved off it', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        defaultValue: 'open',
        options: [
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ],
      },
      { filterId: 'q', label: 'Query', type: 'text', defaultValue: 'urgent' },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${filters}
      .value=${{ status: 'open', q: 'urgent' }}
    ></lr-filter-bar>`);

    // Both filters are explicitly set to exactly their own declared default -- a bar whose
    // defaults narrow the view on load must not claim the user narrowed it.
    expect(
      hasActiveFiltersRow(el),
      'no row at all while every active filter is still at its default'
    ).to.equal(false);

    el.value = { status: 'closed', q: 'urgent' };
    await el.updateComplete;
    expect(
      chipTexts(el),
      'status moved off its default and is shown; q is still at its default and stays hidden'
    ).to.deep.equal(['Status: Closed']);
  });

  it('"changed" shows a filter with no declared defaultValue as soon as it has any value', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${[
        { filterId: 'q', label: 'Query', type: 'text' },
      ] as LyraFilterBarFilterDefinition[]}
      .value=${{ q: 'urgent' }}
    ></lr-filter-bar>`);

    expect(chipTexts(el)).to.deep.equal(['Query: urgent']);
  });

  it('"changed" compares a multi-select array to defaultValue positionally, not as an order-insensitive set', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${[
        {
          filterId: 'tags',
          label: 'Tags',
          type: 'combobox',
          multiple: true,
          defaultValue: ['urgent', 'billing'],
          options: [
            { value: 'urgent', label: 'Urgent' },
            { value: 'billing', label: 'Billing' },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    // Identical set, reversed order: NOT treated as still-at-default (positional comparison).
    el.value = { tags: ['billing', 'urgent'] };
    await el.updateComplete;
    expect(
      hasActiveFiltersRow(el),
      'a reordered array is a different value under positional comparison'
    ).to.equal(true);

    // Exact same order: at-default, hidden.
    el.value = { tags: ['urgent', 'billing'] };
    await el.updateComplete;
    expect(
      hasActiveFiltersRow(el),
      'the exact default array, in the same order, is at-default'
    ).to.equal(false);
  });

  it('"changed" compares a date-range value to its defaultValue as a plain string', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${[
        {
          filterId: 'range',
          label: 'Active period',
          type: 'date-range',
          defaultValue: '2026-01-01/2026-01-31',
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    el.value = { range: '2026-01-01/2026-01-31' };
    await el.updateComplete;
    expect(hasActiveFiltersRow(el), 'exactly its own default range: hidden').to.equal(false);

    el.value = { range: '2026-02-01/2026-02-28' };
    await el.updateComplete;
    expect(chipTexts(el).length, 'a different range: shown').to.equal(1);
  });

  it('"hidden" never renders the row, even while filters are active', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="hidden"
      .filters=${basicFilters}
      .value=${{ status: 'open', tags: ['urgent'] }}
    ></lr-filter-bar>`);

    expect(hasActiveFiltersRow(el)).to.equal(false);
    expect(el.hasActiveFilters, 'reset-button gating is unaffected by this property').to.be.true;
  });

  it('removing a chip under "changed" still clears the filter, exactly like "all"', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        defaultValue: 'open',
        options: [
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ],
      },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${filters}
      .value=${{ status: 'closed' }}
    ></lr-filter-bar>`);

    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(Object.hasOwn(el.value, 'status'), 'the filter is cleared, not reset to its default').to.equal(
      false
    );
  });
});

describe('hasChangedFilters', () => {
  /** One filter per shape `filterValueEqualsDefault` handles: a plain string, a `readonly
   *  string[]`, and a boolean (only a control-less `'chip'` filter carries one). */
  const defaultedFilters = (): LyraFilterBarFilterDefinition[] =>
    [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        defaultValue: 'open',
        options: [
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ],
      },
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        multiple: true,
        defaultValue: ['urgent', 'billing'],
        options: [
          { value: 'urgent', label: 'Urgent' },
          { value: 'billing', label: 'Billing' },
        ],
      },
      {
        filterId: 'mine',
        label: 'Only mine',
        type: 'chip',
        defaultValue: true,
        clearValue: false,
      },
    ] as LyraFilterBarFilterDefinition[];

  const atDefaults = (): Record<string, unknown> => ({
    status: 'open',
    tags: ['urgent', 'billing'],
    mine: true,
  });

  it('reads false while every filter sits at its own declared defaultValue, even though hasActiveFilters reads true', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${defaultedFilters()}
      .value=${atDefaults()}
    ></lr-filter-bar>`);

    expect(el.hasActiveFilters, 'the bar genuinely holds values').to.equal(true);
    expect(
      el.hasChangedFilters,
      'but a bar whose defaults narrow the view on load has not been narrowed by the user'
    ).to.equal(false);
  });

  it('flips to true once a string filter moves off its default, and reset() returns it to false', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${defaultedFilters()}
      .value=${atDefaults()}
    ></lr-filter-bar>`);

    el.value = { ...atDefaults(), status: 'closed' };
    await el.updateComplete;
    expect(el.hasChangedFilters).to.equal(true);

    el.reset();
    await el.updateComplete;
    expect(el.hasChangedFilters, 'reset() restores every declared default').to.equal(false);
    expect(el.hasActiveFilters, 'and those defaults are still real values').to.equal(true);
  });

  it('compares a readonly string[] default positionally, exactly like the chip row does', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${defaultedFilters()}
      .value=${atDefaults()}
    ></lr-filter-bar>`);

    el.value = { ...atDefaults(), tags: ['billing', 'urgent'] };
    await el.updateComplete;
    expect(
      el.hasChangedFilters,
      'the same set in a different order is a different value'
    ).to.equal(true);

    el.value = { ...atDefaults(), tags: ['urgent', 'billing'] };
    await el.updateComplete;
    expect(el.hasChangedFilters, 'the exact default array, same order').to.equal(false);
  });

  it('compares a boolean default, and counts clearing a defaulted filter as a change', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${defaultedFilters()}
      .value=${atDefaults()}
    ></lr-filter-bar>`);

    // `false` is canonical-empty, so the key is dropped and `mine` reads back as its clearValue.
    el.value = { ...atDefaults(), mine: false };
    await el.updateComplete;
    expect(
      el.hasChangedFilters,
      'a defaulted filter the user turned off differs from its own default'
    ).to.equal(true);
    expect(
      Object.hasOwn(el.value, 'mine'),
      'and it is genuinely empty rather than holding false'
    ).to.equal(false);
  });

  it('counts a filter with no declared defaultValue as changed the moment it holds any value', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        { filterId: 'q', label: 'Query', type: 'text' },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    expect(el.hasChangedFilters, 'pristine, with no default to differ from').to.equal(false);

    el.value = { q: 'urgent' };
    await el.updateComplete;
    expect(el.hasChangedFilters, 'there is nothing for it to still equal').to.equal(true);

    el.value = {};
    await el.updateComplete;
    expect(el.hasChangedFilters, 'cleared again').to.equal(false);
  });

  it('stays false for a pristine filter whose cleared reading is a non-undefined sentinel', async () => {
    // A 'chip' filter's absent key reads back as its declared clearValue, not `undefined`, so a
    // bare `Object.is(value, def.defaultValue)` over every filter would report a pristine bar as
    // changed. Empty is empty regardless of which sentinel spells it.
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        { filterId: 'day', label: 'Day', type: 'chip', clearValue: '' },
        { filterId: 'ids', label: 'Ids', type: 'chip', clearValue: [] },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    expect(el.hasChangedFilters).to.equal(false);
    expect(el.hasActiveFilters).to.equal(false);
  });
});

describe('reset button enablement under activeFiltersDisplay', () => {
  const defaultedFilters = (): LyraFilterBarFilterDefinition[] =>
    [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        defaultValue: 'open',
        options: [
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ],
      },
      { filterId: 'q', label: 'Query', type: 'text', defaultValue: 'urgent' },
    ] as LyraFilterBarFilterDefinition[];

  const atDefaults = () => ({ status: 'open', q: 'urgent' });

  const resetButton = (el: LyraFilterBar): HTMLElement & { disabled: boolean } =>
    el.shadowRoot!.querySelector('[part="reset-button"]') as HTMLElement & {
      disabled: boolean;
    };

  it('disables reset under "changed" while every filter still sits at its own default, and enables it once one moves', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${defaultedFilters()}
      .value=${atDefaults()}
    ></lr-filter-bar>`);

    expect(el.hasActiveFilters, 'the bar does hold values').to.equal(true);
    expect(
      resetButton(el).disabled,
      'nothing to reset TO -- the bar is already at its own defaults'
    ).to.equal(true);

    el.value = { ...atDefaults(), status: 'closed' };
    await el.updateComplete;
    expect(resetButton(el).disabled, 'one filter moved off its default').to.equal(false);
  });

  it('keeps reset enabled for the identical all-defaults bar under "all" and "hidden" (non-regression)', async () => {
    for (const display of ['all', 'hidden'] as const) {
      const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
        active-filters-display=${display}
        .filters=${defaultedFilters()}
        .value=${atDefaults()}
      ></lr-filter-bar>`);

      expect(
        resetButton(el).disabled,
        `${display} gates reset on hasActiveFilters, exactly as it always has`
      ).to.equal(false);
    }
  });

  it('keeps reset enabled for an all-defaults bar with activeFiltersDisplay left unset (unset-regression)', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${defaultedFilters()}
      .value=${atDefaults()}
    ></lr-filter-bar>`);

    expect(el.activeFiltersDisplay).to.equal('all');
    expect(resetButton(el).disabled).to.equal(false);
  });

  it('still lets disabled/loading disable reset under "changed"', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${defaultedFilters()}
      .value=${{ status: 'closed', q: 'urgent' }}
    ></lr-filter-bar>`);

    expect(resetButton(el).disabled).to.equal(false);

    el.loading = true;
    await el.updateComplete;
    expect(resetButton(el).disabled, 'loading still wins').to.equal(true);

    el.loading = false;
    el.disabled = true;
    await el.updateComplete;
    expect(resetButton(el).disabled, 'disabled still wins').to.equal(true);
  });

  it('still restores every declared defaultValue from the reset button under "changed"', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      active-filters-display="changed"
      .filters=${defaultedFilters()}
      .value=${{ status: 'closed', q: 'billing' }}
    ></lr-filter-bar>`);

    const listener = oneEvent(el, 'lr-reset');
    resetButton(el).click();
    await listener;
    await el.updateComplete;

    expect(el.value).to.deep.equal(atDefaults());
    expect(el.hasChangedFilters, 'and the button disables itself again').to.equal(false);
    expect(resetButton(el).disabled).to.equal(true);
  });
});

describe("reset()", () => {
  it("keeps the reset action on the same default size tier and rendered height as adjacent fields", async () => {
    const el = (await fixture(html`
      <lr-filter-bar .filters=${basicFilters} .value=${{ status: "open" }}></lr-filter-bar>
    `)) as LyraFilterBar;
    const select = control(el, "status") as HTMLElement & { updateComplete: Promise<unknown> };
    const resetButton = el.shadowRoot!.querySelector('[part="reset-button"]') as HTMLElement & {
      size: string;
      updateComplete: Promise<unknown>;
    };
    await Promise.all([select.updateComplete, resetButton.updateComplete]);
    const selectTrigger = select.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const buttonBase = resetButton.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

    expect(resetButton.size).to.equal("m");
    expect(buttonBase.getBoundingClientRect().height).to.be.closeTo(
      selectTrigger.getBoundingClientRect().height,
      1,
    );
  });

  it("disables the reset button until a filter becomes active, and while loading/disabled", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const resetButton = el.shadowRoot!.querySelector(
      '[part="reset-button"]'
    ) as HTMLElement & { disabled: boolean };
    expect(resetButton.disabled).to.be.true;

    el.value = { status: "open" };
    await el.updateComplete;
    expect(resetButton.disabled).to.be.false;

    el.loading = true;
    await el.updateComplete;
    expect(resetButton.disabled).to.be.true;
    el.loading = false;

    el.disabled = true;
    await el.updateComplete;
    expect(resetButton.disabled).to.be.true;
  });

  it("restores every filter to its own defaultValue (or unset), clears touched state, and emits lr-input then lr-reset", async () => {
    const defaultTags = ["urgent"];
    const filtersWithDefault: LyraFilterBarFilterDefinition[] = [
      {
        ...(basicFilters[0]! as Extract<
          LyraFilterBarFilterDefinition,
          { type: 'select' }
        >),
        defaultValue: "open",
      },
      {
        ...(basicFilters[1]! as Extract<
          LyraFilterBarFilterDefinition,
          { type: 'combobox'; multiple: true }
        >),
        defaultValue: defaultTags,
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filtersWithDefault}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "closed", tags: ["urgent"] };
    await el.updateComplete;

    const events: string[] = [];
    el.addEventListener("lr-input", () => events.push("lr-input"));
    el.addEventListener("lr-reset", () => events.push("lr-reset"));
    const resetPromise = oneEvent(el, "lr-reset");
    el.reset();
    const resetEvent = await resetPromise;
    expect(events).to.deep.equal(["lr-input", "lr-reset"]);
    expect(resetEvent.detail.value).to.deep.equal({ status: "open", tags: ["urgent"] });
    expect(el.value).to.deep.equal({ status: "open", tags: ["urgent"] });
    defaultTags.push("billing");
    expect(el.value['tags']).to.deep.equal(["urgent"]);
  });

  it("is a no-op while disabled", async () => {
    const el = (await fixture(
      html`<lr-filter-bar disabled .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "open" };
    let fired = false;
    el.addEventListener("lr-reset", () => (fired = true));
    el.reset();
    expect(fired).to.be.false;
    expect(el.value).to.deep.equal({ status: "open" });
  });
});

describe('active chip localization, strings forwarding, and hostile icon sanitization', () => {
  it('formats active-filter chips through retrievalFilterChipLabel while preserving bdi isolation', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${basicFilters}
      .value=${{ status: 'open' }}
      .strings=${{ retrievalFilterChipLabel: '{key} ： {value}' }}
    ></lr-filter-bar>`);
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"]')!;
    expect(chip.textContent?.trim()).to.equal('Status ： Open');
    const bdis = [...chip.querySelectorAll('bdi')].map((node) => node.textContent);
    expect(bdis).to.deep.equal(['Status', 'Open']);

    el.strings = { retrievalFilterChipLabel: '{value} ({key})' };
    await el.updateComplete;
    expect(chip.textContent?.trim()).to.equal('Open (Status)');
    expect([...chip.querySelectorAll('bdi')].map((node) => node.textContent)).to.deep.equal(['Open', 'Status']);
  });

  it('forwards .strings onto checkbox-menu dropdown and reset button', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'teams',
        label: 'Teams',
        type: 'checkbox-menu',
        options: [{ value: 'core', label: 'Core' }],
      },
    ];
    const customStrings = { close: 'Fermer', filterBarReset: 'Reinitialiser' };
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${filters}
      .strings=${customStrings}
    ></lr-filter-bar>`);
    await el.updateComplete;
    const dropdown = el.shadowRoot!.querySelector<HTMLElement & { strings?: unknown }>('lr-dropdown')!;
    const resetButton = el.shadowRoot!.querySelector<HTMLElement & { strings?: unknown }>('[part="reset-button"]')!;
    expect(dropdown.strings).to.deep.equal(customStrings);
    expect(resetButton.strings).to.deep.equal(customStrings);
  });

  it('omits hostile icon values on definitions and options without throwing during render', async () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const throwingToString = { toString() { throw new Error('boom'); } };
    const fakeTemplate = {
      ['_$litType$']: 1,
      get strings() { throw new Error('fake template'); },
      values: [],
    };
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    el.filters = [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        icon: Symbol('bad'),
        options: [
          { value: 'a', label: 'A', icon: revoked.proxy },
          { value: 'b', label: 'B', icon: throwingToString },
          { value: 'c', label: 'C', icon: fakeTemplate },
          { value: 'd', label: 'D', icon: html`<span data-safe-icon>*</span>` },
        ],
      },
    ] as unknown as LyraFilterBarFilterDefinition[];
    await el.updateComplete;
    const select = control(el, 'status');
    expect(select.querySelector(':scope > [slot="start"]') === null).to.equal(true);
    const options = [...select.querySelectorAll('lr-option')];
    expect(options.length).to.equal(4);
    expect(options[0]!.querySelector('[slot="start"]') === null).to.equal(true);
    expect(options[1]!.querySelector('[slot="start"]') === null).to.equal(true);
    expect(options[2]!.querySelector('[slot="start"]') === null).to.equal(true);
    expect(options[3]!.querySelector('[data-safe-icon]')?.textContent).to.equal('*');
  });
});
