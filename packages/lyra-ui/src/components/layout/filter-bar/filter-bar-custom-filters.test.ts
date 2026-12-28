import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-checkbox.js';
import '../../lr-time-range.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition, LyraFilterBarInputDetail } from '../../lr-filter-bar.js';
import { basicFilters, control, effectiveLocaleOf } from '../../../../test/filter-bar-fixtures.js';

expectLocaleFallback('de', ['chooseDate', 'datePickerTitleDescription', 'filterBarActiveFilters', 'filterBarReset', 'nextMonth', 'noMatches', 'openCalendar', 'previousMonth', 'removeWithContext', 'retrievalFilterChipLabel', 'selectValueMissing']);

expectLocaleFallback('fr', ['filterBarActiveFilters', 'filterBarReset', 'removeWithContext', 'retrievalFilterChipLabel']);

describe('combobox tag/tag-label/tags part forwarding', () => {
  it('forwards tag/tag-label/tags through filter-control-* aliases, reaching the rendered chip', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        multiple: true,
        options: [
          { value: 'urgent', label: 'Urgent' },
          { value: 'billing', label: 'Billing' },
        ],
      },
    ];
    const wrapper = (await fixture(html`
      <div>
        <style>
          lr-filter-bar::part(filter-control-tag) {
            --tag-max-size: 300px;
          }
          lr-filter-bar::part(filter-control-tag-label) {
            letter-spacing: 3px;
          }
          lr-filter-bar::part(filter-control-tags) {
            background-color: rgb(11, 22, 33);
          }
        </style>
        <lr-filter-bar .filters=${filters} .value=${{ tags: ['urgent'] }}></lr-filter-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;

    const combobox = control(el, 'tags') as HTMLElement & { updateComplete: Promise<unknown> };
    await combobox.updateComplete;

    const tag = combobox.shadowRoot!.querySelector<HTMLElement>('[part~="tag"]');
    expect(tag !== null, 'the selected-value chip renders').to.be.true;
    // max-inline-size stays `min(100%, <length>)` at computed-value time (the percentage operand
    // can't resolve without a containing block yet) -- assert the threaded length, not a fully
    // resolved pixel value.
    expect(
      getComputedStyle(tag!).maxInlineSize,
      'tag alias reaches the rendered chip'
    ).to.include('300px');

    const tagLabel = combobox.shadowRoot!.querySelector<HTMLElement>('[part="tag-label"]');
    expect(tagLabel !== null, 'the chip label renders').to.be.true;
    expect(
      getComputedStyle(tagLabel!).letterSpacing,
      'tag-label alias reaches the rendered chip label'
    ).to.equal('3px');

    const tags = combobox.shadowRoot!.querySelector<HTMLElement>('[part="tags"]');
    expect(tags !== null, 'the tag container renders').to.be.true;
    expect(
      getComputedStyle(tags!).backgroundColor,
      'tags alias reaches the tag container'
    ).to.equal('rgb(11, 22, 33)');
  });

  it('forwards tag-overflow through filter-control-tag-overflow, distinguishing the "+N" indicator from an ordinary tag', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        multiple: true,
        options: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
          { value: 'c', label: 'C' },
          { value: 'd', label: 'D' },
        ],
      },
    ];
    const wrapper = (await fixture(html`
      <div>
        <style>
          lr-filter-bar::part(filter-control-tag) {
            background-color: rgb(1, 2, 3);
          }
          lr-filter-bar::part(filter-control-tag-overflow) {
            background-color: rgb(9, 8, 7);
          }
        </style>
        <lr-filter-bar .filters=${filters} .value=${{ tags: ['a', 'b', 'c', 'd'] }}></lr-filter-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;

    const combobox = control(el, 'tags') as HTMLElement & { updateComplete: Promise<unknown> };
    await combobox.updateComplete;

    // The combobox's own `maxOptionsVisible` default (3, not forwarded by the filter-bar) leaves
    // one value ("d") past the cap, rendering the "+1" overflow indicator alongside the 3 shown tags.
    const overflow = combobox.shadowRoot!.querySelector<HTMLElement>('[part~="tag-overflow"]');
    expect(overflow !== null, 'the overflow indicator renders').to.be.true;
    expect(
      getComputedStyle(overflow!).backgroundColor,
      'tag-overflow alias reaches only the overflow indicator'
    ).to.equal('rgb(9, 8, 7)');

    const ordinaryTags = [...combobox.shadowRoot!.querySelectorAll<HTMLElement>('[part~="tag"]')].filter(
      (tag) => !tag.getAttribute('part')!.includes('tag-overflow')
    );
    expect(ordinaryTags).to.have.length(3);
    for (const tag of ordinaryTags) {
      expect(
        getComputedStyle(tag).backgroundColor,
        'tag alias reaches every ordinary tag, not the overflow indicator'
      ).to.equal('rgb(1, 2, 3)');
    }
  });
});

describe('per-filter field part handle', () => {
  it('renders "field field-<filterId>" for every CSS-ident-safe filterId', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    );
    const fields = [...el.shadowRoot!.querySelectorAll('[part~="field"]')];
    expect(fields.map((field) => field.getAttribute('part'))).to.deep.equal([
      'field field-status',
      'field field-tags',
      'field field-created',
      'field field-range',
    ]);
  });

  it('scopes a consumer rule to exactly one field through ::part(field-<id>), leaving siblings unchanged', async () => {
    const wrapper = (await fixture(html`
      <div>
        <style>
          lr-filter-bar::part(field-status) {
            flex: 2 1 20rem;
          }
        </style>
        <lr-filter-bar .filters=${basicFilters}></lr-filter-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;

    const fields = [...el.shadowRoot!.querySelectorAll('[part~="field"]')] as HTMLElement[];
    const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);

    const statusStyle = getComputedStyle(fields[0]!);
    expect(statusStyle.flexGrow, 'the targeted field grows').to.equal('2');
    expect(statusStyle.flexBasis, 'the targeted field gets the rule\'s own basis').to.equal(
      `${rootFontSize * 20}px`
    );

    const siblingStyle = getComputedStyle(fields[1]!);
    expect(siblingStyle.flexGrow, 'an untargeted sibling field is unaffected').to.equal('1');
    expect(siblingStyle.flexBasis, 'an untargeted sibling field keeps the default basis').to.equal(
      `${rootFontSize * 12}px`
    );
  });

  it('leaves the blanket ::part(field) selector matching every field (multi-token part list)', async () => {
    const wrapper = (await fixture(html`
      <div>
        <style>
          lr-filter-bar::part(field) {
            background-color: rgb(10, 20, 30);
          }
        </style>
        <lr-filter-bar .filters=${basicFilters}></lr-filter-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;

    const fields = [...el.shadowRoot!.querySelectorAll('[part~="field"]')] as HTMLElement[];
    expect(fields.length).to.equal(basicFilters.length);
    for (const field of fields) {
      expect(getComputedStyle(field).backgroundColor).to.equal('rgb(10, 20, 30)');
    }
  });

  it('drops the per-filter handle for a filterId containing whitespace, so a hostile id cannot inject a second part token', async () => {
    // The real `active-filters` part name belongs to the active-filter chip row -- a filterId
    // that embeds a space could otherwise fabricate that exact token on this unrelated field div
    // ("x active-filters" naively becomes the tokens "field-x" and "active-filters"), letting a
    // page-wide `::part(active-filters)` rule bleed onto it. Compare against a benign sibling
    // field rather than a hardcoded default value, since a UA's own default for an unset property
    // is not guaranteed to be a fixed cross-engine constant.
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'x active-filters', label: 'Hostile', type: 'text' },
      { filterId: 'safe', label: 'Safe', type: 'text' },
    ];
    const wrapper = (await fixture(html`
      <div>
        <style>
          lr-filter-bar::part(active-filters) {
            background-color: rgb(9, 9, 9);
          }
        </style>
        <lr-filter-bar .filters=${filters}></lr-filter-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;

    const fields = [...el.shadowRoot!.querySelectorAll('[part~="field"]')] as HTMLElement[];
    expect(fields.length).to.equal(2);
    expect(fields[0]!.getAttribute('part'), 'no fabricated second token').to.equal('field');
    expect(
      getComputedStyle(fields[0]!).backgroundColor,
      'the fabricated active-filters token never matched -- same as an untargeted sibling'
    ).to.equal(getComputedStyle(fields[1]!).backgroundColor);
    expect(getComputedStyle(fields[0]!).backgroundColor).to.not.equal('rgb(9, 9, 9)');
  });

  it('drops the per-filter handle for a filterId starting with a digit or a hyphen-digit (not a bare CSS ident)', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: '1status', label: 'Numeric', type: 'text' },
    ];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    const field = el.shadowRoot!.querySelector('[part~="field"]') as HTMLElement;
    expect(field.getAttribute('part')).to.equal('field');
  });
});

describe("custom filters", () => {
  it("renders an existing control with controlled value, disabled, required, and error state", async () => {
    let renderedFilterId = "";
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "archived",
        label: "Include archived",
        type: "custom",
        required: true,
        custom: {
          adapter: {
            valueFromEvent: (event) =>
              (event as CustomEvent<{ checked: boolean }>).detail.checked,
            clearValue: false,
            formatValue: (value) => (value === true ? "Enabled" : "Disabled"),
          },
          render: (context) => {
            renderedFilterId = context.filterId;
            return html`
              <lr-checkbox
                aria-label=${context.label}
                .checked=${context.value === true}
                ?disabled=${context.disabled}
                ?required=${context.required}
                .errorText=${context.errorText}
                @lr-change=${context.onValueChange}
                @focusout=${context.onFocusout}
              ></lr-checkbox>
            `;
          },
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const wrapper = control(el, "archived");
    const checkbox = wrapper.querySelector("lr-checkbox") as HTMLElement & {
      checked: boolean;
      errorText: string;
    };

    expect(renderedFilterId).to.equal("archived");
    expect(checkbox.checked).to.be.false;
    expect(checkbox.errorText).to.equal("");
    expect(el.invalidFilterIds).to.deep.equal(["archived"]);

    const inputPromise = oneEvent(el, "lr-input");
    checkbox.click();
    const input = (await inputPromise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(input.detail.value).to.deep.equal({ archived: true });
    expect(el.value).to.deep.equal({ archived: true });
    expect(el.shadowRoot!.querySelector('[part="chip"]')!.textContent!.trim()).to.equal(
      "Include archived: Enabled"
    );

    el.value = { archived: false };
    await el.updateComplete;
    expect(checkbox.checked).to.be.false;
    expect(el.hasActiveFilters).to.be.false;

    el.reportValidity();
    await el.updateComplete;
    expect(checkbox.errorText).to.equal("This field is required.");
    expect(el.checkValidity()).to.be.false;

    el.disabled = true;
    await el.updateComplete;
    expect(checkbox.hasAttribute("disabled")).to.be.true;
    el.disabled = false;
    el.value = { archived: true };
    await el.updateComplete;
    el.reset();
    expect(el.value).to.deep.equal({});
  });

  it("adapts a two-handle lr-time-range and clears it through its active chip", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "window",
        label: "Time window",
        type: "custom",
        custom: {
          adapter: {
            valueFromEvent: (event) => {
              const { start, end } = (
                event as CustomEvent<{ start: number; end: number }>
              ).detail;
              return `${start}/${end}`;
            },
            clearValue: "",
          },
          render: (context) => {
            const [start, end] =
              typeof context.value === "string" && context.value.includes("/")
                ? context.value.split("/").map(Number)
                : [20, 80];
            return html`
              <lr-time-range
                aria-label=${context.label}
                min="0"
                max="100"
                .start=${Number.isFinite(start) ? start : 20}
                .end=${Number.isFinite(end) ? end : 80}
                ?disabled=${context.disabled}
                @lr-change=${context.onChange}
                @focusout=${context.onFocusout}
              ></lr-time-range>
            `;
          },
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const range = control(el, "window").querySelector("lr-time-range") as HTMLElement & {
      start: number;
      end: number;
    };
    await (range as unknown as HTMLElement & { updateComplete: Promise<unknown> })
      .updateComplete;

    const handle = range.shadowRoot!.querySelector(
      '[part="handle-start"]'
    ) as HTMLElement;
    const inputPromise = oneEvent(el, "lr-input");
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    handle.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
    const input = (await inputPromise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(input.detail.value['window']).to.equal("21/80");
    expect(el.value['window']).to.equal("21/80");

    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    chip.dispatchEvent(
      new CustomEvent("lr-remove", { bubbles: true, composed: true, detail: {} })
    );
    await el.updateComplete;
    expect(Object.hasOwn(el.value, 'window')).to.equal(false);
    expect(el.hasActiveFilters).to.be.false;
  });

  it("lets an eventless custom control set a string array and uses the default list chip label", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "reviewers",
        label: "Reviewers",
        type: "custom",
        custom: {
          adapter: { valueFromEvent: () => undefined, clearValue: undefined },
          render: (context) => html`
            <button type="button" @click=${() => context.setValue(["Ada", "Lin"])}>Assign reviewers</button>
          `,
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const button = control(el, "reviewers").querySelector("button") as HTMLButtonElement;

    const inputPromise = oneEvent(el, "lr-input");
    button.click();
    const input = (await inputPromise) as CustomEvent<LyraFilterBarInputDetail>;
    await el.updateComplete;

    expect(input.detail.filterId).to.equal("reviewers");
    expect(input.detail.value).to.deep.equal({ reviewers: ["Ada", "Lin"] });
    expect(el.value).to.deep.equal({ reviewers: ["Ada", "Lin"] });
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    const display = new Intl.ListFormat(effectiveLocaleOf(el), {
      style: "long",
      type: "conjunction",
    }).format(["Ada", "Lin"]);
    expect(chip.textContent!.trim()).to.equal(`Reviewers: ${display}`);
  });

  it("formats a custom filter with no formatValue and a boolean value via String()", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "flag",
        label: "Flag",
        type: "custom",
        custom: {
          adapter: { valueFromEvent: () => true, clearValue: false },
          render: () => html`<span></span>`,
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { flag: true };
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    expect(chip.textContent!.trim()).to.equal("Flag: true");
  });

  it('threads effectiveLocale into a custom filter formatValue, like every built-in filter type (regression)', async () => {
    const seenLocales: string[] = [];
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'flag',
        label: 'Flag',
        type: 'custom',
        custom: {
          adapter: {
            valueFromEvent: () => true,
            clearValue: false,
            formatValue: (value, locale) => {
              seenLocales.push(locale);
              return `${value}/${locale}`;
            },
          },
          render: () => html`<span></span>`,
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar lang="fr" .filters=${filters}></lr-filter-bar>`,
    )) as LyraFilterBar;
    el.value = { flag: true };
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    expect(chip.textContent!.trim()).to.equal('Flag: true/fr');
    expect(seenLocales).to.deep.equal(['fr']);
  });

  it("drops a stale custom control write after its filter schema has been superseded", async () => {
    let capturedSetValue: ((value: string) => void) | undefined;
    const buildFilters = (): LyraFilterBarFilterDefinition[] => [
      {
        filterId: "flag",
        label: "Flag",
        type: "custom",
        custom: {
          adapter: { valueFromEvent: () => undefined, clearValue: "" },
          render: (context) => {
            capturedSetValue = context.setValue;
            return html`<span></span>`;
          },
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${buildFilters()}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(capturedSetValue).to.exist;
    const staleSetValue = capturedSetValue!;

    // Reassigning filters deep-clones fresh definitions and bumps the schema generation,
    // superseding the closure captured by the first render above.
    el.filters = buildFilters();
    await el.updateComplete;

    let fired = false;
    el.addEventListener("lr-input", () => (fired = true));
    staleSetValue("late");
    await el.updateComplete;

    expect(fired, "a superseded custom context must not commit a value").to.be.false;
    expect(el.value).to.deep.equal({});
  });

  it("ignores a stale custom control focusout event superseded by a schema change, but honors a fresh one", async () => {
    let staleOnFocusout: (() => void) | undefined;
    let freshOnFocusout: (() => void) | undefined;
    const buildFilters = (): LyraFilterBarFilterDefinition[] => [
      {
        filterId: "flag",
        label: "Flag",
        type: "custom",
        required: true,
        custom: {
          adapter: { valueFromEvent: () => "", clearValue: "" },
          render: (context) => {
            if (!staleOnFocusout) staleOnFocusout = context.onFocusout;
            freshOnFocusout = context.onFocusout;
            return html`<span data-error-text=${context.errorText}></span>`;
          },
        },
      },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${buildFilters()}></lr-filter-bar>`
    )) as LyraFilterBar;
    expect(staleOnFocusout).to.exist;

    el.filters = buildFilters();
    await el.updateComplete;
    expect(freshOnFocusout).to.exist;
    expect(freshOnFocusout).to.not.equal(staleOnFocusout);

    staleOnFocusout!();
    await el.updateComplete;
    expect(
      control(el, "flag").querySelector("span")!.getAttribute("data-error-text"),
      "a superseded closure must not reveal the current control's error"
    ).to.equal("");

    freshOnFocusout!();
    await el.updateComplete;
    expect(
      control(el, "flag").querySelector("span")!.getAttribute("data-error-text")
    ).to.equal("This field is required.");
  });

  it("renews the schema abort signal on reconnect so a re-attached custom control is not permanently aborted", async () => {
    let latestSignal: AbortSignal | undefined;
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: "flag",
        label: "Flag",
        type: "custom",
        custom: {
          adapter: { valueFromEvent: () => "", clearValue: "" },
          render: (context) => {
            latestSignal = context.signal;
            return html`<span></span>`;
          },
        },
      },
    ];
    const container = await fixture<HTMLDivElement>(html`<div>
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    </div>`);
    const el = container.querySelector("lr-filter-bar") as LyraFilterBar;
    await el.updateComplete;
    const firstSignal = latestSignal;
    expect(firstSignal?.aborted).to.be.false;

    el.remove();
    expect(firstSignal?.aborted, "disconnect aborts the in-flight schema signal").to.be.true;

    container.append(el);
    await el.updateComplete;

    expect(latestSignal, "reconnect re-renders with a fresh signal").to.not.equal(firstSignal);
    expect(latestSignal?.aborted).to.be.false;
  });
});

describe("filters setter validation", () => {
  it("treats a non-array truthy filters value as empty rather than throwing", async () => {
    const el = (await fixture(html`<lr-filter-bar></lr-filter-bar>`)) as LyraFilterBar;
    el.filters = ({ not: "an array" } as unknown) as LyraFilterBarFilterDefinition[];
    await el.updateComplete;
    expect(el.filters).to.deep.equal([]);
  });

  it("drops a select/combobox definition whose options is not an array, keeping well-formed ones", async () => {
    const filters = [
      { filterId: "bad-select", label: "Bad select", type: "select" },
      { filterId: "bad-combo", label: "Bad combo", type: "combobox", options: "not-an-array" },
      { filterId: "good", label: "Good", type: "select", options: [{ value: "a", label: "A" }] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    expect(el.filters.map((f) => f.filterId)).to.deep.equal(["good"]);
  });

  it("drops built-in definitions whose label is missing or non-string", async () => {
    const filters = [
      { filterId: "bad-select", type: "select", options: [] },
      { filterId: "bad-combo", label: 42, type: "combobox", options: [] },
      { filterId: "bad-text", type: "text" },
      { filterId: "bad-date", type: "date" },
      { filterId: "good", label: "Good", type: "select", options: [] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );

    expect(el.filters.map((definition) => definition.filterId)).to.deep.equal(["good"]);
    expect(
      Array.from(el.shadowRoot!.querySelectorAll("[data-filter-id]"), (field) =>
        field.getAttribute("data-filter-id")
      )
    ).to.deep.equal(["good"]);
  });

  it("drops a custom definition with no adapter, keeping well-formed ones", async () => {
    const filters = [
      {
        filterId: "bad-custom",
        label: "Bad custom",
        type: "custom",
        custom: { render: () => html`<span></span>` },
      },
      { filterId: "good", label: "Good", type: "select", options: [] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    expect(el.filters.map((f) => f.filterId)).to.deep.equal(["good"]);
  });

  it("drops a definition whose label is missing, non-string, or blank, keeping well-formed ones", async () => {
    const filters = [
      { filterId: "bad-select", type: "select", options: [] },
      { filterId: "bad-combobox", label: "   ", type: "combobox", options: [] },
      { filterId: "bad-text", label: 42, type: "text" },
      { filterId: "bad-date", label: null, type: "date" },
      { filterId: "good", label: "Good", type: "select", options: [] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    expect(el.filters.map((f) => f.filterId)).to.deep.equal(["good"]);
  });

  it("deduplicates a circular reference inside a filter definition instead of recursing forever", async () => {
    const circular: Record<string, unknown> = { tone: "urgent" };
    circular["self"] = circular;
    const filters = [
      {
        filterId: "status",
        label: "Status",
        type: "select",
        options: [{ value: "open", label: "Open" }],
        meta: circular,
      },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    expect(el.filters.length).to.equal(1);
    const stored = el.filters[0] as unknown as { meta: { tone: string; self: unknown } };
    expect(stored.meta.tone).to.equal("urgent");
    expect(stored.meta.self === stored.meta).to.be.true;
  });

  it('snapshots hostile and oversized definition metadata without invoking accessors', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    const revokedDefinitions = Proxy.revocable<unknown[]>([], {});
    revokedDefinitions.revoke();
    expect(() => {
      el.filters = revokedDefinitions.proxy as LyraFilterBarFilterDefinition[];
    }).not.to.throw();
    expect(el.filters).to.deep.equal([]);

    const revokedEntry = Proxy.revocable<Record<string, unknown>>({}, {});
    revokedEntry.revoke();
    const revokedMetadata = Proxy.revocable<Record<string, unknown>>({}, {});
    revokedMetadata.revoke();
    const lengthTrap = new Proxy(['ignored'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('hostile array length');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const indexTrap = new Proxy(['ignored'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') throw new Error('hostile array entry');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const prototypeTrap = new Proxy({}, {
      getPrototypeOf(): never {
        throw new Error('hostile prototype');
      },
    });
    const descriptorsTrap = new Proxy({}, {
      ownKeys(): never {
        throw new Error('hostile descriptors');
      },
    });
    let accessorReads = 0;
    const accessorMetadata: Record<string, unknown> = {};
    Object.defineProperty(accessorMetadata, 'unsafe', {
      enumerable: true,
      get() {
        accessorReads += 1;
        return 'do not read';
      },
    });
    let deep: Record<string, unknown> = { leaf: 'bounded' };
    for (let depth = 0; depth < 18; depth += 1) deep = { child: deep };
    const wide = Object.fromEntries(
      Array.from({ length: 10_001 }, (_, index) => [`key-${index}`, index])
    );
    const sparse = new Array(2);
    const hostileDefinition = new Proxy(function hostileDefinition() {}, {
      get(): never {
        throw new Error('hostile definition');
      },
    });
    const filters = [
      revokedEntry.proxy,
      hostileDefinition,
      {
        filterId: 'safe',
        label: 'Safe',
        type: 'select',
        options: [],
        metadata: {
          revokedMetadata: revokedMetadata.proxy,
          lengthTrap,
          indexTrap,
          prototypeTrap,
          descriptorsTrap,
          accessorMetadata,
          deep,
          wide,
          sparse,
        },
      },
    ] as unknown as LyraFilterBarFilterDefinition[];

    el.filters = filters;
    await el.updateComplete;

    expect(el.filters.map((definition) => definition.filterId)).to.deep.equal(['safe']);
    const metadata = (el.filters[0] as unknown as { metadata: Record<string, unknown> }).metadata;
    expect(accessorReads).to.equal(0);
    expect(Object.hasOwn(metadata, 'revokedMetadata')).to.be.false;
    expect((metadata['lengthTrap'] as unknown[]).length).to.equal(0);
    expect((metadata['indexTrap'] as unknown[]).length).to.equal(0);
    expect((metadata['sparse'] as unknown[]).length).to.equal(0);
    expect(Object.keys(metadata['wide'] as object).length).to.equal(10_000);
  });
});

describe('special filter ids', () => {
  const filters: LyraFilterBarFilterDefinition[] = [
    {
      filterId: '__proto__',
      label: 'Tags',
      type: 'combobox',
      multiple: true,
      required: true,
      options: [
        { value: 'urgent', label: 'Urgent' },
        { value: 'billing', label: 'Billing' },
      ],
    },
    {
      filterId: 'neighbor',
      label: 'Neighbor',
      type: 'select',
      options: [
        { value: 'open', label: 'Open' },
        { value: 'closed', label: 'Closed' },
      ],
    },
  ];

  function expectSafeOwnEntry(
    value: LyraFilterBar['value'],
    expected: readonly string[],
  ): void {
    expect(Object.prototype.hasOwnProperty.call(value, '__proto__')).to.be.true;
    expect(value['__proto__']).to.deep.equal(expected);
    const prototype = Object.getPrototypeOf(value);
    expect(prototype === null || prototype === Object.prototype).to.be.true;
    expect(Array.isArray(prototype)).to.be.false;
  }

  it('normalizes and clones an own __proto__ value while preserving a valid neighbor', async () => {
    const assigned = JSON.parse(
      '{"__proto__":["urgent"],"neighbor":"open"}',
    ) as LyraFilterBar['value'];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${assigned}></lr-filter-bar>
    `);

    const snapshot = el.value;
    expectSafeOwnEntry(snapshot, ['urgent']);
    expect(snapshot['neighbor']).to.equal('open');
    expect(Object.keys(snapshot)).to.deep.equal(['__proto__', 'neighbor']);
    expect(el.hasActiveFilters).to.be.true;
    expect(el.invalidFilterIds).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]')).to.have.length(2);
  });

  it('restores an own __proto__ default and a valid neighbor through reset()', async () => {
    const filtersWithDefaults: LyraFilterBarFilterDefinition[] = [
      {
        ...filters[0]!,
        defaultValue: ['urgent'],
      } as LyraFilterBarFilterDefinition,
      {
        ...filters[1]!,
        defaultValue: 'closed',
      } as LyraFilterBarFilterDefinition,
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${filtersWithDefaults}
        .value=${{ neighbor: 'open' }}
      ></lr-filter-bar>
    `);

    const resetPromise = oneEvent(el, 'lr-reset');
    el.reset();
    const resetEvent = await resetPromise as CustomEvent<{ value: LyraFilterBar['value'] }>;

    expectSafeOwnEntry(el.value, ['urgent']);
    expect(el.value['neighbor']).to.equal('closed');
    expectSafeOwnEntry(resetEvent.detail.value, ['urgent']);
    expect(resetEvent.detail.value['neighbor']).to.equal('closed');
    await el.updateComplete;
    expect(el.invalidFilterIds).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]')).to.have.length(2);
  });

  it('commits and clears an own __proto__ edit without losing a valid neighbor', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${filters}
        .value=${{ neighbor: 'open' }}
      ></lr-filter-bar>
    `);
    const combo = control(el, '__proto__') as HTMLElement & { value: string[] };

    const inputPromise = oneEvent(el, 'lr-input');
    combo.value = ['billing'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    const inputEvent = await inputPromise as CustomEvent<LyraFilterBarInputDetail>;

    expectSafeOwnEntry(el.value, ['billing']);
    expect(el.value['neighbor']).to.equal('open');
    expectSafeOwnEntry(inputEvent.detail.value, ['billing']);
    expect(inputEvent.detail.value['neighbor']).to.equal('open');
    expect(el.invalidFilterIds).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]')).to.have.length(2);

    combo.value = [];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(Object.prototype.hasOwnProperty.call(el.value, '__proto__')).to.be.false;
    expect(el.value['neighbor']).to.equal('open');
    expect(el.invalidFilterIds).to.deep.equal(['__proto__']);
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]')).to.have.length(1);
    const prototype = Object.getPrototypeOf(el.value);
    expect(prototype === null || prototype === Object.prototype).to.be.true;
  });
});

describe("value getter/setter (URL/state serialization contract)", () => {
  it("round-trips a plain object through value, independent of any prior state", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "open", tags: ["urgent", "billing"] };
    await el.updateComplete;
    expect(el.value).to.deep.equal({
      status: "open",
      tags: ["urgent", "billing"],
    });
    expect(
      (control(el, "status") as HTMLElement & { value: string }).value
    ).to.equal("open");
    expect(
      (control(el, "tags") as HTMLElement & { value: string[] }).value
    ).to.deep.equal(["urgent", "billing"]);
  });

  it("passes a scalar controlled value through a single-value combobox with an explicit empty catalog", async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: "assignee", label: "Assignee", type: "combobox", options: [] },
    ];
    const el = (await fixture(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    )) as LyraFilterBar;

    el.value = { assignee: "unlisted" };
    await el.updateComplete;
    const combo = control(el, "assignee") as HTMLElement & {
      multiple: boolean;
      value: string;
    };

    expect(combo.multiple).to.be.false;
    expect(combo.value).to.equal("unlisted");
    expect(combo.querySelectorAll("lr-option").length).to.equal(0);
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    expect(chip.textContent!.trim()).to.equal("Assignee: unlisted");
  });

  it("returns an immutable value snapshot so external mutation cannot corrupt internal state", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    el.value = { status: "open" };
    const snapshot = el.value;
    expect(Object.isFrozen(snapshot)).to.equal(true);
    expect(el.value['status']).to.equal("open");
  });

  it("clones string-array fields at setter, getter, and lr-input boundaries", async () => {
    const el = (await fixture(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    )) as LyraFilterBar;
    const assigned = ["urgent"];

    el.value = { tags: assigned };
    assigned.push("billing");
    expect(el.value['tags']).to.deep.equal(["urgent"]);

    const snapshot = el.value;
    expect(Object.isFrozen(snapshot['tags'])).to.equal(true);
    expect(el.value['tags']).to.deep.equal(["urgent"]);

    const combo = control(el, "tags") as HTMLElement & { value: string[] };
    const inputPromise = oneEvent(el, "lr-input");
    combo.value = ["billing"];
    combo.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const input = (await inputPromise) as CustomEvent<LyraFilterBarInputDetail>;

    expect(Object.isFrozen(input.detail.value)).to.equal(true);
    expect(Object.isFrozen(input.detail.value['tags'])).to.equal(true);
    expect(el.value['tags']).to.deep.equal(["billing"]);
  });
});
