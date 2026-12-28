import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-checkbox.js';
import '../../lr-time-range.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition, LyraFilterBarInputDetail } from '../../lr-filter-bar.js';
import { basicFilters, control, nativeInput } from '../../../../test/filter-bar-fixtures.js';

expectLocaleFallback('de', ['chooseDate', 'datePickerTitleDescription', 'filterBarActiveFilters', 'filterBarReset', 'nextMonth', 'noMatches', 'openCalendar', 'previousMonth', 'removeWithContext', 'selectValueMissing']);

expectLocaleFallback('fr', ['filterBarActiveFilters', 'filterBarReset', 'removeWithContext']);

/** Simulates a user keystroke in a `'text'` filter, driving the real `<lr-input>` input path. */
async function typeInto(
  el: LyraFilterBar,
  filterId: string,
  text: string
): Promise<HTMLInputElement> {
  const native = await nativeInput(el, filterId);
  native.value = text;
  native.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  return native;
}

describe("loading", () => {
  it("renders the status spinner only while loading", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect((el.shadowRoot!.querySelector('[part="status"]')) == null).to.be.true;
    el.loading = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="status"]')!.localName).to.equal(
      "lr-spinner"
    );
  });

  it("leaves filter controls interactive while loading", async () => {
    const el = (await fixture(
      html`<lr-filter-bar loading .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(
      (control(el, "status") as HTMLElement & { disabled: boolean }).disabled
    ).to.be.false;
  });
});

describe("disabled", () => {
  it("disables every composed control and the reset button", async () => {
    const el = (await fixture(
      html`<lr-filter-bar disabled .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(
      (control(el, "status") as HTMLElement & { disabled: boolean }).disabled
    ).to.be.true;
    expect(
      (control(el, "tags") as HTMLElement & { disabled: boolean }).disabled
    ).to.be.true;
    expect(
      (control(el, "created") as HTMLElement & { disabled: boolean }).disabled
    ).to.be.true;
    const resetButton = el.shadowRoot!.querySelector(
      '[part="reset-button"]'
    ) as HTMLElement & { disabled: boolean };
    expect(resetButton.disabled).to.be.true;
  });

  it("renders active-filter chips with no remove affordance, instead of a clickable-but-inert one", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        disabled
        .filters=${basicFilters}
        .value=${{ status: "open" }}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    const chip = el.shadowRoot!.querySelector(
      '[part="chip"]'
    ) as HTMLElement & {
      removable: boolean;
      updateComplete: Promise<unknown>;
    };
    expect((chip) !== (null)).to.equal(true);
    expect(chip.removable).to.be.false;
    expect(chip.hasAttribute("removable")).to.be.false;
    await chip.updateComplete;
    expect((chip.shadowRoot!.querySelector('[part="remove-button"]')) === (null)).to.equal(
      true
    );
  });

  it("does not treat a disabled focusout as a required filter interaction, but preserves enabled focusout", async () => {
    const builtInTypes: Array<
      'select' | 'combobox' | 'date' | 'date-range' | 'text'
    > = [
      "select",
      "combobox",
      "date",
      "date-range",
      "text",
    ];

    for (const type of builtInTypes) {
      const baseDefinition = {
        filterId: "required",
        label: "Required",
        required: true,
      } as const;
      let definition: Exclude<LyraFilterBarFilterDefinition, { multiple: true }>;
      switch (type) {
        case 'select':
        case 'combobox':
          definition = {
            ...baseDefinition,
            type,
            options: [{ value: "yes", label: "Yes" }],
          };
          break;
        case 'date':
        case 'date-range':
        case 'text':
          definition = { ...baseDefinition, type };
          break;
      }
      const filters: LyraFilterBarFilterDefinition[] = [definition];
      const el = (await fixture(
        html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
      )) as LyraFilterBar;
      const composed = control(el, "required") as HTMLElement & {
        errorText: string;
        updateComplete: Promise<unknown>;
      };
      await composed.updateComplete;
      const focusTarget = composed.shadowRoot!.querySelector(
        "input, button"
      ) as HTMLElement;
      focusTarget.focus();
      expect(composed.shadowRoot!.activeElement === focusTarget).to.be.true;

      el.disabled = true;
      await el.updateComplete;
      // WebKit does not force-blur every native control shape. Dispatching the same bubbling,
      // composed event makes the bar's disabled-state contract deterministic in all engines.
      composed.dispatchEvent(
        new FocusEvent("focusout", { bubbles: true, composed: true })
      );
      await el.updateComplete;
      expect(composed.errorText, `${type} disabled focusout`).to.equal("");

      el.disabled = false;
      await el.updateComplete;
      expect(composed.errorText, `${type} remains pristine after re-enable`).to.equal("");

      composed.dispatchEvent(
        new FocusEvent("focusout", { bubbles: true, composed: true })
      );
      await el.updateComplete;
      expect(composed.errorText, `${type} enabled focusout`).to.equal(
        "This field is required."
      );
    }
  });

  it("applies the disabled focusout guard to custom controls too", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "required",
        label: "Required",
        type: "custom",
        required: true,
        custom: {
          adapter: { valueFromEvent: () => "", clearValue: "" },
          render: (context) => html`
            <input
              ?disabled=${context.disabled}
              data-error-text=${context.errorText}
              @focusout=${context.onFocusout}
            >
          `,
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const input = control(el, "required").querySelector("input") as HTMLInputElement;
    input.focus();
    expect(el.shadowRoot!.activeElement === input).to.be.true;

    el.disabled = true;
    await el.updateComplete;
    input.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(input.getAttribute("data-error-text")).to.equal("");

    el.disabled = false;
    await el.updateComplete;
    expect(input.getAttribute("data-error-text")).to.equal("");

    input.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(input.getAttribute("data-error-text")).to.equal(
      "This field is required."
    );
  });
});

describe("validation contract", () => {
  it("reports invalidFilterIds/checkValidity from required-but-unset filters, live (not cached)", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(el.invalidFilterIds).to.deep.equal(["status"]);
    expect(el.checkValidity()).to.be.false;

    el.value = { status: "open" };
    expect(el.invalidFilterIds).to.deep.equal([]);
    expect(el.checkValidity()).to.be.true;
  });

  it("does not reveal an inline error on the composed control until it is touched (focusout)", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(
      (control(el, "status") as HTMLElement & { errorText: string }).errorText
    ).to.equal("");

    control(el, "status").dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(
      (control(el, "status") as HTMLElement & { errorText: string }).errorText
    ).to.equal("This field is required.");
  });

  it("reportValidity() reveals the inline error immediately and returns overall validity", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(el.reportValidity()).to.be.false;
    await el.updateComplete;
    expect(
      (control(el, "status") as HTMLElement & { errorText: string }).errorText
    ).to.equal("This field is required.");

    el.value = { status: "open" };
    expect(el.reportValidity()).to.be.true;
  });

  it("emits lr-validity-change whenever the computed valid/invalidFilterIds actually changes, and not on a no-op edit", async () => {
    const el = document.createElement("lr-filter-bar") as LyraFilterBar;
    el.filters = basicFilters;
    const mountPromise = oneEvent(el, "lr-validity-change");
    document.body.appendChild(el);
    const mountEvent = await mountPromise;
    expect(mountEvent.detail.valid).to.be.false;
    expect(mountEvent.detail.invalidFilterIds).to.deep.equal(["status"]);

    const promise = oneEvent(el, "lr-validity-change");
    el.value = { status: "open" };
    const ev = await promise;
    expect(ev.detail.valid).to.be.true;
    expect(ev.detail.invalidFilterIds).to.deep.equal([]);

    let fired = false;
    el.addEventListener("lr-validity-change", () => (fired = true));
    el.value = { status: "open", created: "2026-01-01" };
    await el.updateComplete;
    expect(
      fired,
      "validity did not actually change, so the event must not re-fire"
    ).to.be.false;

    el.remove();
  });
});

describe("localization", () => {
  it("defaults the reset button and active-filters group label to English with no strings override", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const resetButton = el.shadowRoot!.querySelector(
      '[part="reset-button"]'
    ) as HTMLElement;
    expect(resetButton.textContent!.trim()).to.equal("Reset filters");

    el.value = { status: "open" };
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector(
      '[part="active-filters"]'
    ) as HTMLElement;
    expect(group.getAttribute("aria-label")).to.equal("Active filters");
  });

  it("honors .strings overrides for filterBarReset/filterBarActiveFilters", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        .filters=${basicFilters}
        .strings=${{
          filterBarReset: "Réinitialiser",
          filterBarActiveFilters: "Filtres actifs",
        }}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    const resetButton = el.shadowRoot!.querySelector(
      '[part="reset-button"]'
    ) as HTMLElement;
    expect(resetButton.textContent!.trim()).to.equal("Réinitialiser");

    el.value = { status: "open" };
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector(
      '[part="active-filters"]'
    ) as HTMLElement;
    expect(group.getAttribute("aria-label")).to.equal("Filtres actifs");
  });

  it("reuses the shared fieldRequired key for its own required-error text, honoring its .strings override", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        .filters=${basicFilters}
        .strings=${{ fieldRequired: "Ce champ est requis." }}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    el.reportValidity();
    await el.updateComplete;
    expect(
      (control(el, "status") as HTMLElement & { errorText: string }).errorText
    ).to.equal("Ce champ est requis.");
  });
});

describe("label forwarding", () => {
  it("lets a forwarded host aria-label override the label prop on the internal group", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        label="Report filters"
        aria-label="Author filters"
        .filters=${basicFilters}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("aria-label")).to.equal("Author filters");
  });

  it("preserves an explicitly empty host aria-label instead of replacing it with label", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        label="Report filters"
        aria-label=""
        .filters=${basicFilters}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.hasAttribute("aria-label")).to.be.true;
    expect(base.getAttribute("aria-label")).to.equal("");
  });

  it("falls back to a forwarded host aria-label when label is unset", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        aria-label="Dashboard filters"
        .filters=${basicFilters}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("aria-label")).to.equal("Dashboard filters");
  });
});

describe("RTL and narrow-allocation layout", () => {
  it('renders correctly under dir="rtl" without throwing, and the controls row still reports :dir(rtl)', async () => {
    const el = (await fixture(
      html`<lr-filter-bar dir="rtl" .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    await el.updateComplete;
    const controlsRow = el.shadowRoot!.querySelector(
      '[part="controls"]'
    ) as HTMLElement;
    expect(controlsRow.matches(":dir(rtl)")).to.be.true;
    expect(
      el.shadowRoot!.querySelectorAll('[part="filter-control"]').length
    ).to.equal(basicFilters.length);
  });

  it("wraps onto multiple lines instead of overflowing a 320px allocation", async () => {
    const el = (await fixture(
      html`<lr-filter-bar
        style="inline-size: 320px"
        .filters=${basicFilters}
      ></lr-filter-bar>`
    )) as LyraFilterBar;
    const controlsRow = el.shadowRoot!.querySelector(
      '[part="controls"]'
    ) as HTMLElement;
    expect(getComputedStyle(controlsRow).flexWrap).to.equal("wrap");
  });

  for (const direction of ["ltr", "rtl"] as const) {
    it(`contains one unbroken active-filter chip inside a 320px ${direction.toUpperCase()} allocation`, async () => {
      const longLabel = "LocalizedFilterValueWithoutBreakOpportunity".repeat(100);
      const filters: LyraFilterBarFilterDefinition[] = [
        {
          filterId: "status",
          label: "Status",
          type: "select",
          options: [{ value: "active", label: longLabel }],
        },
      ];
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
          <lr-filter-bar
            style="inline-size: 100%;"
            .filters=${filters}
            .value=${{ status: "active" }}
          ></lr-filter-bar>
        </div>
      `);
      const el = wrapper.querySelector("lr-filter-bar") as LyraFilterBar;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const activeFilters = el.shadowRoot!.querySelector<HTMLElement>('[part="active-filters"]')!;
      const chips = el.shadowRoot!.querySelector<HTMLElement>('[part="chips"]')!;
      const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"]')!;
      await Promise.all([
        (chips as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete,
        (chip as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete,
      ]);

      expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
      expect(el.scrollWidth).to.be.at.most(el.clientWidth);
      expect(base.scrollWidth).to.be.at.most(base.clientWidth);
      expect(activeFilters.scrollWidth).to.be.at.most(activeFilters.clientWidth);
      expect(chips.scrollWidth).to.be.at.most(chips.clientWidth);
      expect(chip.getBoundingClientRect().width).to.be.at.most(320);
      expect(getComputedStyle(activeFilters).direction).to.equal(direction);
    });
  }
});

describe("'text' free-text filters", () => {
  const textFilters: LyraFilterBarFilterDefinition[] = [
    { filterId: "q", label: "Search", type: "text", placeholder: "Search logs" },
    {
      filterId: "severity",
      label: "Severity",
      type: "select",
      options: [
        { value: "error", label: "Error" },
        { value: "warn", label: "Warning" },
      ],
    },
  ];
  const debouncedFilters: LyraFilterBarFilterDefinition[] = [
    {
      filterId: "q",
      label: "Search",
      type: "text",
      placeholder: "Search logs",
      debounce: 60,
    },
    textFilters[1]!,
  ];

  it("composes an lr-input for a text filter, forwarding label/placeholder to its own chrome", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${textFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const composed = control(el, "q") as HTMLElement & {
      label: string;
      placeholder: string;
    };
    expect(composed.localName).to.equal("lr-input");
    expect(composed.label).to.equal("Search");
    expect(composed.placeholder).to.equal("Search logs");
    // No duplicate chrome: the label/hint/error belong to <lr-input>, never re-rendered here.
    expect((el.shadowRoot!.querySelector("label")) == null).to.equal(true);
    const native = await nativeInput(el, "q");
    expect(native.type).to.equal("text");
  });

  it("emits lr-input with the typed value and the changed filterId, with no debounce declared", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${textFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const promise = oneEvent(el, "lr-input");
    await typeInto(el, "q", "timeout");
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.filterId).to.equal("q");
    expect(ev.detail.value).to.deep.equal({ q: "timeout" });
    expect(el.value).to.deep.equal({ q: "timeout" });
  });

  it("never leaks the composed lr-input's own lr-input/lr-change events as this component's", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${textFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const details: unknown[] = [];
    el.addEventListener("lr-input", (e) =>
      details.push((e as CustomEvent).detail)
    );
    let changes = 0;
    el.addEventListener("lr-change", () => (changes += 1));

    const native = await typeInto(el, "q", "abc");
    native.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    await el.updateComplete;

    expect(
      details.length,
      "exactly one lr-input, carrying this component's own detail shape"
    ).to.equal(1);
    expect((details[0] as LyraFilterBarInputDetail).value).to.deep.equal({
      q: "abc",
    });
    expect(
      changes,
      "the inner control's lr-change must not escape this shadow root"
    ).to.equal(0);
  });

  it("debounces rapid keystrokes into a single lr-input carrying the final value", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const values: string[] = [];
    el.addEventListener("lr-input", (e) =>
      values.push(
        String((e as CustomEvent<LyraFilterBarInputDetail>).detail.value['q'])
      )
    );

    await typeInto(el, "q", "t");
    await typeInto(el, "q", "ti");
    await typeInto(el, "q", "tim");
    expect(
      values,
      "nothing is emitted while the debounce is still in flight"
    ).to.deep.equal([]);
    expect(el.value).to.deep.equal({});

    await waitUntil(() => values.length > 0, 'the debounced lr-input commits', { timeout: 2000 });
    expect(values).to.deep.equal(["tim"]);
    expect(el.value).to.deep.equal({ q: "tim" });
  });

  it("flushes a pending debounce on the control's own change (Enter/blur commit)", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const native = await typeInto(el, "q", "flush");
    const promise = oneEvent(el, "lr-input");
    native.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.value).to.deep.equal({ q: "flush" });
  });

  it("shows the query verbatim in its chip, never mangling a slash into an en dash", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${textFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { q: "GET /api/v1" };
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    expect(chip.textContent!.trim()).to.equal("Search: GET /api/v1");
  });

  it("mirrors an external value write into the composed input", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${textFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { q: "from-the-url" };
    await el.updateComplete;
    expect(
      (control(el, "q") as HTMLElement & { value: string }).value
    ).to.equal("from-the-url");
    const native = await nativeInput(el, "q");
    expect(native.value).to.equal("from-the-url");
  });

  it("cancels a pending debounce on reset(), so the stale keystroke never overwrites the reset", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { q: "seed" };
    await el.updateComplete;

    let inputs = 0;
    el.addEventListener("lr-input", () => (inputs += 1));
    await typeInto(el, "q", "draft");
    el.reset();
    // wait-reason: a cancelled debounce must stay silent; only elapsed time can prove no late emit
    await aTimeout(120);

    expect(el.value).to.deep.equal({});
    expect(inputs, "only the reset itself emitted").to.equal(1);
    const native = await nativeInput(el, "q");
    expect(
      native.value,
      "the cancelled draft is synced back out of the field"
    ).to.equal("");
  });

  it("cancels a pending debounce when its chip is removed", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { q: "seed" };
    await el.updateComplete;

    let inputs = 0;
    el.addEventListener("lr-input", () => (inputs += 1));
    await typeInto(el, "q", "draft");
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    chip.dispatchEvent(
      new CustomEvent("lr-remove", {
        bubbles: true,
        composed: true,
        detail: {},
      })
    );
    // wait-reason: a cancelled debounce must stay silent; only elapsed time can prove no late emit
    await aTimeout(120);

    expect(el.value).to.deep.equal({});
    expect(inputs, "only the chip removal itself emitted").to.equal(1);
    const native = await nativeInput(el, "q");
    expect(native.value).to.equal("");
  });

  it('cancels only the removed filter debounce when another text edit is pending', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'first', label: 'First', type: 'text', debounce: 10_000 },
      { filterId: 'second', label: 'Second', type: 'text', debounce: 10_000 },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ first: 'seed' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    await typeInto(el, 'first', 'first draft');
    await typeInto(el, 'second', 'second draft');
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"]')!;

    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    expect(el.value).to.deep.equal({});
    el.remove();
  });

  it('treats a malformed text-input event with no value as an empty edit', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${textFilters}></lr-filter-bar>
    `);
    const composed = control(el, 'q') as HTMLElement & { value?: string };
    Object.defineProperty(composed, 'value', {
      configurable: true,
      value: undefined,
      writable: true,
    });

    composed.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
    expect(el.value).to.deep.equal({});
  });

  it("cancels a pending debounce on disconnect, so a detached bar never emits after teardown", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    let fired = false;
    el.addEventListener("lr-input", () => (fired = true));
    await typeInto(el, "q", "detached");
    el.remove();
    // wait-reason: a cancelled debounce must stay silent after disconnect; only elapsed time can prove no late emit
    await aTimeout(120);
    expect(fired).to.be.false;
    expect(el.value).to.deep.equal({});
  });

  it("cancels and visually reverts a pending debounce when disabled mid-edit", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { q: "authoritative" };
    await el.updateComplete;
    let inputs = 0;
    el.addEventListener("lr-input", () => (inputs += 1));

    await typeInto(el, "q", "uncommitted draft");
    el.disabled = true;
    await el.updateComplete;
    const native = await nativeInput(el, "q");

    expect(native.value).to.equal("authoritative");
    // wait-reason: a cancelled debounce must stay silent after disable; only elapsed time can prove no late emit
    await aTimeout(120);
    expect(el.value).to.deep.equal({ q: "authoritative" });
    expect(inputs).to.equal(0);
  });

  it("cancels a pending debounce when the filter schema is removed or replaced", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const emitted: LyraFilterBarInputDetail[] = [];
    el.addEventListener("lr-input", (event) => {
      emitted.push((event as CustomEvent<LyraFilterBarInputDetail>).detail);
    });
    await typeInto(el, "q", "stale draft");

    el.filters = [
      { filterId: "q", label: "Replacement", type: "select", options: [] },
    ];
    await el.updateComplete;
    // wait-reason: a cancelled debounce must stay silent after schema replacement; only elapsed time can prove no late emit
    await aTimeout(120);

    expect(emitted).to.deep.equal([]);
    expect(el.value).to.deep.equal({});
    expect(control(el, "q").localName).to.equal("lr-select");
  });

  it("restores the authoritative text value after disconnect and reconnect", async () => {
    const container = await fixture<HTMLDivElement>(html`<div>
      <lr-filter-bar
        .filters=${debouncedFilters}
        .value=${{ q: "saved" }}
      ></lr-filter-bar>
    </div>`);
    const el = container.querySelector("lr-filter-bar") as LyraFilterBar;
    const native = await typeInto(el, "q", "uncommitted");

    el.remove();
    container.append(el);
    await nextFrame();
    await (
      control(el, "q") as HTMLElement & { updateComplete: Promise<unknown> }
    ).updateComplete;

    expect(el.value).to.deep.equal({ q: "saved" });
    expect(native.value).to.equal("saved");
  });

  it("keeps the caret and the typed text across a re-render triggered mid-typing", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${debouncedFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const native = await typeInto(el, "q", "abcdef");
    native.setSelectionRange(3, 3);

    // Any unrelated state change re-renders the whole bar while the debounce is still pending;
    // a controlled `.value=` binding would push the stale (empty) model value back into the field.
    el.loading = true;
    await el.updateComplete;
    await (
      control(el, "q") as HTMLElement & { updateComplete: Promise<unknown> }
    ).updateComplete;
    expect(native.value).to.equal("abcdef");
    expect(native.selectionStart).to.equal(3);

    // …and the commit itself, which re-renders again, must not disturb it either.
    await waitUntil(() => (el.value as { q?: string }).q === 'abcdef', 'the debounced commit lands', { timeout: 2000 });
    await el.updateComplete;
    await (
      control(el, "q") as HTMLElement & { updateComplete: Promise<unknown> }
    ).updateComplete;
    expect(el.value).to.deep.equal({ q: "abcdef" });
    expect(native.value).to.equal("abcdef");
    expect(native.selectionStart).to.equal(3);
  });

  it("reveals a required text filter's error on blur, not per keystroke, and flushes first", async () => {
    const requiredText: LyraFilterBarFilterDefinition[] = [
      { filterId: "q", label: "Search", type: "text", required: true, debounce: 400 },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${requiredText}></lr-filter-bar>`
    )) as LyraFilterBar;
    const composed = control(el, "q") as HTMLElement & { errorText: string };
    expect(composed.errorText).to.equal("");

    await typeInto(el, "q", "hello");
    await el.updateComplete;
    expect(
      composed.errorText,
      "an in-flight debounce must not flash a required error"
    ).to.equal("");

    control(el, "q").dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(el.value, "blur flushes the pending debounce").to.deep.equal({
      q: "hello",
    });
    expect(
      composed.errorText,
      "the flushed value satisfies required, so no error is revealed"
    ).to.equal("");
  });

  it("still reveals the required error on blur when the text filter is genuinely empty", async () => {
    const requiredText: LyraFilterBarFilterDefinition[] = [
      { filterId: "q", label: "Search", type: "text", required: true, debounce: 60 },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${requiredText}></lr-filter-bar>`
    )) as LyraFilterBar;
    control(el, "q").dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(
      (control(el, "q") as HTMLElement & { errorText: string }).errorText
    ).to.equal("This field is required.");
    expect(el.invalidFilterIds).to.deep.equal(["q"]);
  });

  it("disables the composed text input along with every other control", async () => {
    const el = (await fixture(
      html`<lr-filter-bar disabled .filters=${textFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect((control(el, "q") as HTMLElement & { disabled: boolean }).disabled)
      .to.be.true;
    let fired = false;
    el.addEventListener("lr-input", () => (fired = true));
    await typeInto(el, "q", "nope");
    // wait-reason: negative assertion: a disabled bar must never emit
    await aTimeout(120);
    expect(fired).to.be.false;
    expect(el.value).to.deep.equal({});
  });

  it("is accessible with a text filter populated, its chip shown, and a revealed required error", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "q",
        label: "Search",
        type: "text",
        placeholder: "Search logs",
        debounce: 60,
      },
      {
        ...(textFilters[1]! as Extract<
          LyraFilterBarFilterDefinition,
          { type: 'select' }
        >),
        required: true,
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { q: "GET /api/v1" };
    el.reportValidity();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]').length).to.equal(1);
    await expect(el).to.be.accessible();
  });
});

describe("accessibility", () => {
  it("is accessible in the empty (no filters, no active state) default render", async () => {
    const el = (await fixture(
      html`<lr-filter-bar></lr-filter-bar>`
    )) as LyraFilterBar;
    await expect(el).to.be.accessible();
  });

  it("is accessible in a populated state: active filters, loading spinner, and a revealed required error", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = {
      status: "open",
      tags: ["urgent", "billing"],
      created: "2026-02-01",
    };
    el.loading = true;
    el.reportValidity();
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="chip"]').length).to.equal(3);
    expect(el.shadowRoot!.querySelector('[part="status"]')).to.exist;
    await expect(el).to.be.accessible();
  });
});

// The bar is the dashboard filter shape lr-date-picker's quick-range row was built for, yet its
// 'date-range' definition had no way to pass `presets` to the lr-date-input it composes -- the
// documented escape hatch (type: 'custom') means hand-rendering that control plus a full adapter
// just to set one property, and forfeits the built-in date-range chip localization.
describe("date-range presets", () => {
  const PRESETS = [
    { label: "Last 7 days", start: "2026-08-13", end: "2026-08-19" },
    { label: "This month", start: "2026-08-01", end: "2026-08-31" },
  ];

  const withPresets = (presets: unknown = PRESETS): LyraFilterBarFilterDefinition[] =>
    [
      {
        filterId: "period",
        label: "Active period",
        type: "date-range",
        presets,
      },
    ] as unknown as LyraFilterBarFilterDefinition[];

  async function bar(
    filters: LyraFilterBarFilterDefinition[]
  ): Promise<LyraFilterBar> {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    await el.updateComplete;
    return el;
  }

  const dateInput = (el: LyraFilterBar, id = "period") =>
    control(el, id) as HTMLElement & {
      open: boolean;
      value: string;
      presets: readonly { label: string }[];
      updateComplete: Promise<unknown>;
    };

  /** Clicks a quick-range button through both shadow boundaries (bar -> date input -> picker). */
  async function clickPreset(el: LyraFilterBar, index: number): Promise<void> {
    const input = dateInput(el);
    input.open = true;
    await input.updateComplete;
    const picker = input.shadowRoot!.querySelector('[part~="date-picker"]') as
      | (HTMLElement & { updateComplete: Promise<unknown> })
      | null;
    await picker!.updateComplete;
    const buttons = picker!.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part~="preset-button"]'
    );
    buttons[index]!.click();
  }

  it("forwards a date-range filter's presets to the composed date input", async () => {
    const el = await bar(withPresets());

    expect(dateInput(el).presets.length).to.equal(2);
    expect(dateInput(el).presets[0]!.label).to.equal("Last 7 days");
  });

  it("ignores presets on a single 'date' filter, which has no range to name", async () => {
    const el = await bar([
      {
        filterId: "created",
        label: "Created",
        type: "date",
        presets: PRESETS,
      },
    ] as unknown as LyraFilterBarFilterDefinition[]);

    expect(dateInput(el, "created").presets.length).to.equal(0);
  });

  it("surfaces the applied preset on lr-input alongside filterId", async () => {
    const el = await bar(withPresets());
    const promise = oneEvent(el, "lr-input");

    await clickPreset(el, 0);

    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.filterId).to.equal("period");
    expect(ev.detail.value['period']).to.equal("2026-08-13/2026-08-19");
    expect(ev.detail.appliedPreset?.label).to.equal("Last 7 days");
  });

  it("reports the preset the definition owns, so a querystring can round-trip it", async () => {
    const el = await bar(withPresets());
    const promise = oneEvent(el, "lr-input");

    await clickPreset(el, 1);

    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    const definition = el.filters[0] as { presets: readonly unknown[] };
    expect(ev.detail.appliedPreset).to.equal(definition.presets[1]);
  });

  it("round-trips a caller-supplied preset id onto the lr-input detail", async () => {
    const el = await bar(
      withPresets([
        { label: "Last 7 days", start: "2026-08-13", end: "2026-08-19", id: "last-7-days" },
        { label: "This month", start: "2026-08-01", end: "2026-08-31", id: "this-month" },
      ]),
    );
    const promise = oneEvent(el, "lr-input");

    await clickPreset(el, 1);

    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.appliedPreset?.id).to.equal("this-month");
  });

  it("omits the applied preset for a hand-committed date change", async () => {
    const el = await bar(withPresets());
    const input = dateInput(el);
    const promise = oneEvent(el, "lr-input");

    input.value = "2026-01-01/2026-01-31";
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));

    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.value['period']).to.equal("2026-01-01/2026-01-31");
    expect(ev.detail.appliedPreset).to.equal(undefined);
  });

  it("leaves a date-range filter that declares no presets exactly as it was", async () => {
    const el = await bar([
      { filterId: "period", label: "Active period", type: "date-range" },
    ] as LyraFilterBarFilterDefinition[]);
    const input = dateInput(el);
    input.open = true;
    await input.updateComplete;
    const picker = input.shadowRoot!.querySelector('[part~="date-picker"]') as
      HTMLElement & { updateComplete: Promise<unknown> };
    await picker.updateComplete;

    expect(input.presets.length, "no quick-range list reaches the control").to.equal(0);
    expect(
      picker.shadowRoot!.querySelectorAll('[part~="preset-button"]').length,
      "and no quick-range row renders"
    ).to.equal(0);

    const promise = oneEvent(el, "lr-input");
    input.value = "2026-01-01/2026-01-31";
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;

    expect(Object.keys(ev.detail.value)).to.deep.equal(["period"]);
    expect(ev.detail.filterId).to.equal("period");
    expect(ev.detail.appliedPreset).to.equal(undefined);
  });
});
