import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, oneEvent, aTimeout, waitUntil } from "@open-wc/testing";
import "../../lr-filter-bar.js";
import "../../lr-checkbox.js";
import "../../lr-time-range.js";
import type {
  LyraFilterBar,
  LyraFilterBarFilterDefinition,
  LyraFilterBarInputDetail,
} from "../../lr-filter-bar.js";

const basicFilters: LyraFilterBarFilterDefinition[] = [
  {
    filterId: "status",
    label: "Status",
    type: "select",
    options: [
      { value: "open", label: "Open" },
      { value: "closed", label: "Closed" },
    ],
    required: true,
  },
  {
    filterId: "tags",
    label: "Tags",
    type: "combobox",
    multiple: true,
    options: [
      { value: "urgent", label: "Urgent" },
      { value: "billing", label: "Billing" },
    ],
  },
  { filterId: "created", label: "Created", type: "date" },
  { filterId: "range", label: "Active period", type: "date-range" },
];

expectLocaleFallback('de', ['chooseDate', 'datePickerTitleDescription', 'filterBarActiveFilters', 'filterBarReset', 'nextMonth', 'noMatches', 'openCalendar', 'previousMonth', 'removeWithContext', 'selectValueMissing']);
expectLocaleFallback('fr', ['filterBarActiveFilters', 'filterBarReset', 'removeWithContext']);

it("uses filterId as the public filter-definition identity", async () => {
  const filters = [
    {
      filterId: "status",
      label: "Status",
      type: "select",
      options: [{ value: "open", label: "Open" }],
    },
  ] as unknown as LyraFilterBarFilterDefinition[];
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar .filters=${filters}></lr-filter-bar>
  `);

  expect(control(el, "status").localName).to.equal("lr-select");
});

it('contains a throwing chip shadow-root activeElement getter while removing an active filter', async () => {
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar .filters=${basicFilters} .value=${{ status: 'open' }}></lr-filter-bar>
  `);
  const chip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[part="chip"]')!;
  const root = chip.shadowRoot!;
  const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
  let partialRoot: ShadowRoot | undefined;
  let partialPrior: PropertyDescriptor | undefined;
  let unavailable = true;
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get(): Element {
      if (unavailable) throw new TypeError('active element unavailable');
      return {} as Element;
    },
  });
  try {
    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await el.updateComplete;
    unavailable = false;
    el.value = { status: 'open' };
    await el.updateComplete;
    const partialChip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[part="chip"]')!;
    partialRoot = partialChip.shadowRoot!;
    partialPrior = Object.getOwnPropertyDescriptor(partialRoot, 'activeElement');
    Object.defineProperty(partialRoot, 'activeElement', {
      configurable: true,
      get(): Element {
        return {} as Element;
      },
    });
    partialChip
      .dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(Object.hasOwn(el.value, 'status')).to.equal(false);
  } finally {
    if (prior) Object.defineProperty(root, 'activeElement', prior);
    else delete (root as unknown as { activeElement?: unknown }).activeElement;
    if (partialRoot) {
      if (partialPrior) Object.defineProperty(partialRoot, 'activeElement', partialPrior);
      else delete (partialRoot as unknown as { activeElement?: unknown }).activeElement;
    }
  }
});

function control(el: LyraFilterBar, filterId: string): HTMLElement {
  return el.shadowRoot!.querySelector(
    `[data-filter-id="${filterId}"]`
  ) as HTMLElement;
}

function effectiveLocaleOf(el: LyraFilterBar): string {
  return (el as unknown as { readonly effectiveLocale: string }).effectiveLocale;
}

/** The native `<input>` inside a `'text'` filter's composed `<lr-input>`. */
async function nativeInput(
  el: LyraFilterBar,
  filterId: string
): Promise<HTMLInputElement> {
  const composed = control(el, filterId) as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await composed.updateComplete;
  return composed.shadowRoot!.querySelector("input") as HTMLInputElement;
}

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

it("renders one composed control per filter, matched to its declared type", async () => {
  const el = (await fixture(
    html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
  )) as LyraFilterBar;
  expect(control(el, "status").localName).to.equal("lr-select");
  expect(control(el, "status").querySelectorAll("lr-option").length).to.equal(
    2
  );
  expect(control(el, "tags").localName).to.equal("lr-combobox");
  expect((control(el, "tags") as HTMLElement & { multiple: boolean }).multiple)
    .to.be.true;
  expect(control(el, "created").localName).to.equal("lr-date-input");
  expect(
    (control(el, "created") as HTMLElement & { mode: string }).mode
  ).to.equal("single");
  expect(control(el, "range").localName).to.equal("lr-date-input");
  expect(
    (control(el, "range") as HTMLElement & { mode: string }).mode
  ).to.equal("range");
});

it('treats a foreign boolean false as empty for every built-in filter path', async () => {
  const el = (await fixture(
    html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
  )) as LyraFilterBar;

  el.value = { status: false };
  await el.updateComplete;

  expect(Object.hasOwn(el.value, 'status')).to.be.false;
  expect(el.hasActiveFilters).to.be.false;
  expect(el.invalidFilterIds).to.deep.equal(['status']);
  expect(el.checkValidity()).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="active-filters"]') === null).to.be.true;
});

it("forwards common field and input parts from every built-in composed control", async () => {
  const filters: LyraFilterBarFilterDefinition[] = [
    ...basicFilters.slice(0, 3),
    { filterId: "query", label: "Query", type: "text" },
  ];
  const wrapper = (await fixture(html`
    <div>
      <style>
        lr-filter-bar::part(filter-control-field) {
          outline: 7px solid rgb(1, 2, 3);
        }
        lr-filter-bar::part(filter-control-input) {
          caret-color: rgb(4, 5, 6);
        }
      </style>
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-filter-bar") as LyraFilterBar;
  await el.updateComplete;

  const probes = [
    ["status", '[part~="trigger"]'],
    ["tags", '[part~="combobox"]'],
    ["created", '[part~="input-wrapper"]'],
    ["query", '[part~="input-wrapper"]'],
  ] as const;
  for (const [id, selector] of probes) {
    const composed = control(el, id) as HTMLElement & { updateComplete: Promise<unknown> };
    await composed.updateComplete;
    const field = composed.shadowRoot!.querySelector<HTMLElement>(selector);
    expect(field !== null, `${id} field probe`).to.be.true;
    expect(getComputedStyle(field!).outlineWidth, `${id} field alias`).to.equal("7px");
  }

  const inputs = [
    ["status", '[part~="display-input"]'],
    ["tags", '[part~="combobox-input"]'],
    ["created", '[part~="input"]'],
    ["query", '[part~="input"]'],
  ] as const;
  for (const [id, selector] of inputs) {
    const composed = control(el, id);
    const input = composed.shadowRoot!.querySelector<HTMLElement>(selector);
    expect(input !== null, `${id} input probe`).to.be.true;
    expect(getComputedStyle(input!).caretColor, `${id} input alias`).to.equal("rgb(4, 5, 6)");
  }
});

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

it("forwards each filter definition's label to its composed control's own label prop", async () => {
  const el = (await fixture(
    html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
  )) as LyraFilterBar;
  expect(
    (control(el, "status") as HTMLElement & { label: string }).label
  ).to.equal("Status");
  expect(
    (control(el, "tags") as HTMLElement & { label: string }).label
  ).to.equal("Tags");
});

it("treats a null/undefined filters or value as empty rather than throwing", async () => {
  const el = (await fixture(
    html`<lr-filter-bar></lr-filter-bar>`
  )) as LyraFilterBar;
  expect(el.filters).to.deep.equal([]);
  expect(el.value).to.deep.equal({});
  el.filters = null;
  el.value = null;
  await el.updateComplete;
  expect(el.filters).to.deep.equal([]);
  expect(el.value).to.deep.equal({});
  el.filters = undefined;
  el.value = undefined;
  await el.updateComplete;
  expect(el.filters).to.deep.equal([]);
  expect(el.value).to.deep.equal({});
});

it("keeps the first unique, nonempty, whitespace-stable filterId", async () => {
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar
      .filters=${[
        { filterId: "", label: "Empty", type: "select", options: [] },
        { filterId: " spaced ", label: "Spaced", type: "select", options: [] },
        { filterId: "status", label: "First", type: "select", options: [] },
        { filterId: "status", label: "Duplicate", type: "select", options: [] },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>
  `);

  expect(el.filters.map((definition) => definition.filterId)).to.deep.equal([
    "status",
  ]);
  expect(
    Array.from(el.shadowRoot!.querySelectorAll("[data-filter-id]"), (field) =>
      field.getAttribute("data-filter-id")
    )
  ).to.deep.equal(["status"]);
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

it('normalizes hostile controlled-value descriptors without invoking accessors', async () => {
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar .filters=${basicFilters}></lr-filter-bar>
  `);
  const revokedValue = Proxy.revocable<Record<string, unknown>>({}, {});
  revokedValue.revoke();
  expect(() => {
    el.value = revokedValue.proxy as never;
  }).not.to.throw();
  expect(el.value).to.deep.equal({});

  const revokedField = Proxy.revocable<unknown[]>([], {});
  revokedField.revoke();
  el.value = { tags: revokedField.proxy as never };
  expect(el.value).to.deep.equal({});

  const lengthTrap = new Proxy(['ignored'], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('hostile field length');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  el.value = { tags: lengthTrap };
  expect(el.value).to.deep.equal({});

  const indexTrap = new Proxy(['ignored'], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') throw new Error('hostile field entry');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  el.value = { tags: indexTrap };
  expect(el.value['tags']).to.equal(undefined);

  let accessorReads = 0;
  const accessorValue: Record<string, unknown> = {};
  Object.defineProperty(accessorValue, 'tags', {
    enumerable: true,
    get() {
      accessorReads += 1;
      return ['unsafe'];
    },
  });
  el.value = accessorValue as never;
  expect(accessorReads).to.equal(0);
  expect(el.value).to.deep.equal({});

  const mixed = new Array(4);
  mixed[1] = 'kept';
  mixed[2] = 42;
  Object.defineProperty(mixed, '3', {
    enumerable: true,
    get() {
      accessorReads += 1;
      return 'unsafe';
    },
  });
  el.value = { tags: mixed, status: undefined };
  expect(el.value['tags']).to.deep.equal(['kept']);
  expect(accessorReads).to.equal(0);

  el.value = { status: {} as never };
  expect(el.value).to.deep.equal({});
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
      },
      {
        ...filters[1]!,
        defaultValue: 'closed',
      },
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

it('honors array clear values and custom empty predicates during normalization', async () => {
  const render = () => html`<span>Custom</span>`;
  const filters = [
    {
      filterId: 'array-equal',
      label: 'Array equal',
      type: 'custom',
      custom: {
        adapter: { valueFromEvent: () => [], clearValue: [] },
        render,
      },
    },
    {
      filterId: 'array-different',
      label: 'Array different',
      type: 'custom',
      custom: {
        adapter: { valueFromEvent: () => [], clearValue: ['clear'] },
        render,
      },
    },
    {
      filterId: 'predicate',
      label: 'Predicate',
      type: 'custom',
      custom: {
        adapter: {
          valueFromEvent: () => '',
          clearValue: '',
          isEmpty: (value: unknown) => value === 'empty',
        },
        render,
      },
    },
  ] as LyraFilterBarFilterDefinition[];
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar .filters=${filters}></lr-filter-bar>
  `);

  el.value = {
    'array-equal': [],
    'array-different': ['other'],
    predicate: 'empty',
  };
  expect(el.value).to.deep.equal({ 'array-different': ['other'] });

  el.value = { predicate: 'full' };
  expect(el.value).to.deep.equal({ predicate: 'full' });
});

it("falls back to rendering lr-select for an unrecognized filter type", async () => {
  const filters = [
    {
      filterId: "weird",
      label: "Weird",
      type: "unknown-type",
      options: [{ value: "a", label: "A" }],
    },
  ] as unknown as LyraFilterBarFilterDefinition[];
  const el = await fixture<LyraFilterBar>(
    html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
  );
  expect(control(el, "weird").localName).to.equal("lr-select");
});

it('keeps malformed-but-bounded display values inert and renders an optionless unknown type', async () => {
  const filters = [
    {
      filterId: 'custom-undefined',
      label: 'Custom',
      type: 'custom',
      custom: {
        adapter: {
          valueFromEvent: () => undefined,
          clearValue: false,
        },
        render: () => html`<span>Custom control</span>`,
      },
    },
    { filterId: 'choice-boolean', label: 'Choice', type: 'select', options: [] },
    { filterId: 'text-boolean', label: 'Text', type: 'text' },
    { filterId: 'date-boolean', label: 'Date boolean', type: 'date' },
    { filterId: 'date-malformed', label: 'Date malformed', type: 'date' },
    { filterId: 'date-shape', label: 'Date shape', type: 'date' },
    { filterId: 'range-shape', label: 'Range shape', type: 'date-range' },
    { filterId: 'unknown', label: 'Unknown', type: 'future-control' },
  ] as unknown as LyraFilterBarFilterDefinition[];
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar .filters=${filters}></lr-filter-bar>
  `);

  el.value = {
    'custom-undefined': undefined,
    'choice-boolean': true,
    'text-boolean': true,
    'date-boolean': true,
    'date-malformed': 'not-a-date',
    'date-shape': '2026-01-01/extra',
    'range-shape': '2026-01-01',
  };
  await el.updateComplete;

  expect(control(el, 'unknown').localName).to.equal('lr-select');
  expect(control(el, 'unknown').querySelectorAll('lr-option')).to.have.length(0);
  const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="chip"]')].map(
    (chip) => chip.textContent!.trim()
  );
  expect(labels).to.deep.equal([
    'Custom:',
    'Choice:',
    'Text:',
    'Date boolean:',
    'Date malformed: not-a-date',
    'Date shape: 2026-01-01/extra',
    'Range shape: 2026-01-01',
  ]);
});

it('ignores disabled and stale chip-removal callbacks', async () => {
  const el = await fixture<LyraFilterBar>(html`
    <lr-filter-bar .filters=${basicFilters} .value=${{ status: 'open' }}></lr-filter-bar>
  `);
  await el.updateComplete;
  const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"]')!;
  el.disabled = true;
  await el.updateComplete;
  chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
  expect(el.value['status']).to.equal('open');

  el.disabled = false;
  el.filters = [];
  expect(() => {
    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
  }).not.to.throw();
  await el.updateComplete;
  expect(el.filters).to.deep.equal([]);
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
          { type: 'combobox' }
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
      let definition: LyraFilterBarFilterDefinition;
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

it("renders an option's optional icon into lr-option's leading start slot for select and combobox", async () => {
  const dot = (tone: string) =>
    html`<span data-tone=${tone} class="option-dot">•</span>`;
  const el = (await fixture(html`<lr-filter-bar
    .filters=${[
      {
        filterId: "status",
        label: "Status",
        type: "select",
        options: [
          { value: "open", label: "Open", icon: dot("open") },
          { value: "closed", label: "Closed" },
        ],
      },
      {
        filterId: "owner",
        label: "Owner",
        type: "combobox",
        options: [{ value: "ada", label: "Ada", icon: dot("ada") }],
      },
    ] as LyraFilterBarFilterDefinition[]}
  ></lr-filter-bar>`)) as LyraFilterBar;
  await el.updateComplete;

  const options = [...el.shadowRoot!.querySelectorAll("lr-option")];
  expect(options.length).to.equal(3);
  const adornments = options.map(
    (option) => option.querySelector('[slot="start"] .option-dot')?.getAttribute("data-tone") ?? null,
  );
  expect(adornments).to.deep.equal(["open", null, "ada"]);
  // The adornment is decorative chrome, never part of the option's accessible name.
  expect(options[0]!.querySelector('[slot="start"]')!.getAttribute("aria-hidden")).to.equal("true");
  expect(options[0]!.textContent?.trim()).to.contain("Open");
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

describe('value/filters assignment order (regression)', () => {
  it('does not permanently drop a value field assigned before its matching filters definition', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    // Same microtask -- .value lands while _filters is still empty, so 'status' is not yet a
    // known filter id. Must not be permanently discarded once `filters` declares it right after.
    el.value = { status: 'open' };
    el.filters = basicFilters;
    await el.updateComplete;
    expect(el.value['status']).to.equal('open');
  });

  it('does not permanently drop a value field in the equivalent Lit template binding order', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .value=${{ status: 'open' }} .filters=${basicFilters}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(el.value['status']).to.equal('open');
  });
});

describe('field wrapper part and design tokens', () => {
  it(
    'renders part="field" with the previous flex-basis and the previous controls-row gap when unset (unset-regression)',
    async () => {
      const el = await fixture<LyraFilterBar>(
        html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
      );

      expect(
        el.shadowRoot!.querySelector('.filter-field') === null,
        'the former private class name is gone'
      ).to.be.true;
      // `[part~=]`, not `[part=]`: the field wrapper's part attribute is now a token list
      // ("field field-<filterId>", see the 'per-filter field part handle' describe block below),
      // so an exact-string match would find nothing. `[part~=]` mirrors how `::part(field)`
      // itself matches -- against one token in the list, not the whole attribute value -- which is
      // exactly the byte-identical-behavior contract this regression test exists to prove.
      const fields = el.shadowRoot!.querySelectorAll('[part~="field"]');
      expect(fields.length, 'one field wrapper per filter').to.equal(basicFilters.length);

      const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const field = fields[0] as HTMLElement;
      expect(getComputedStyle(field).flexBasis).to.equal(`${rootFontSize * 12}px`);

      const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
      expect(getComputedStyle(controls).gap).to.equal(`${rootFontSize * 0.5}px`);
    }
  );

  it('themes the field flex-basis through --lr-filter-bar-field-basis', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        style="--lr-filter-bar-field-basis: 40px"
        .filters=${basicFilters}
      ></lr-filter-bar>
    `);
    const field = el.shadowRoot!.querySelector('[part~="field"]') as HTMLElement;
    expect(getComputedStyle(field).flexBasis).to.equal('40px');
  });

  it('themes the controls row gap through --lr-filter-bar-gap', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        style="--lr-filter-bar-gap: 37px"
        .filters=${basicFilters}
      ></lr-filter-bar>
    `);
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    expect(getComputedStyle(controls).gap).to.equal('37px');
  });
});

describe('end slot', () => {
  it('hides the end wrapper part, claiming no layout space, while nothing is slotted (unset-regression)', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    );
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(end, 'the end wrapper always renders').to.exist;
    expect(end.hidden, 'hidden while unused').to.equal(true);
  });

  it('renders host-supplied end content inside the controls row, next to the reset button', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${basicFilters}>
        <button slot="end" id="save-search" type="button">Save search</button>
      </lr-filter-bar>
    `);
    await el.updateComplete;

    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(end.hidden, 'unhidden once real content is slotted').to.equal(false);
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    expect(controls.contains(end), 'the end part renders inside the controls row').to.equal(true);

    const slot = end.querySelector('slot[name="end"]') as HTMLSlotElement;
    const assigned = slot.assignedElements();
    expect(assigned).to.have.lengthOf(1);
    expect((assigned[0] as HTMLElement).id).to.equal('save-search');
  });
});

describe("'text'/'combobox' control passthrough (clearable/size/icon/inputType)", () => {
  const passthroughFilters: LyraFilterBarFilterDefinition[] = [
    { filterId: 'q', label: 'Search', type: 'text' },
    {
      filterId: 'tags',
      label: 'Tags',
      type: 'combobox',
      multiple: true,
      options: [{ value: 'urgent', label: 'Urgent' }],
    },
  ];

  it(
    'defaults to clearable=false, size="m", type="text", and no start-slot content when unset (unset-regression)',
    async () => {
      const el = await fixture<LyraFilterBar>(
        html`<lr-filter-bar .filters=${passthroughFilters}></lr-filter-bar>`
      );

      const input = control(el, 'q') as HTMLElement & { clearable: boolean; size: string; type: string };
      expect(input.hasAttribute('clearable')).to.equal(false);
      expect(input.size).to.equal('m');
      expect(input.type).to.equal('text');
      expect(input.querySelector('[slot="start"]') === null, 'no icon adornment').to.be.true;

      const combo = control(el, 'tags') as HTMLElement & { clearable: boolean; size: string };
      expect(combo.hasAttribute('clearable')).to.equal(false);
      expect(combo.size).to.equal('m');
      expect(combo.querySelector('[slot="start"]') === null, 'no icon adornment').to.be.true;
    }
  );

  it('forwards clearable/size/inputType/icon to the composed lr-input for a text filter', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'q',
        label: 'Search',
        type: 'text',
        clearable: true,
        size: 'l',
        inputType: 'search',
        icon: html`<span id="icon-content">*</span>`,
      },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const input = control(el, 'q') as HTMLElement & { clearable: boolean; size: string; type: string };

    expect(input.clearable).to.equal(true);
    expect(input.size).to.equal('l');
    expect(input.type).to.equal('search');

    const wrapper = input.querySelector('[slot="start"]') as HTMLElement;
    expect(wrapper, 'icon renders into the start slot').to.exist;
    expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
    expect(wrapper.hasAttribute('inert'), 'inert, so it cannot take focus').to.equal(true);
    expect(wrapper.querySelector('#icon-content'), 'the icon content itself is present').to.exist;
  });

  it('forwards clearable/size/icon to the composed lr-combobox for a combobox filter', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        clearable: true,
        size: 's',
        icon: html`<span id="combo-icon">*</span>`,
        options: [{ value: 'urgent', label: 'Urgent' }],
      },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const combo = control(el, 'tags') as HTMLElement & { clearable: boolean; size: string };

    expect(combo.clearable).to.equal(true);
    expect(combo.size).to.equal('s');

    const wrapper = combo.querySelector('[slot="start"]') as HTMLElement;
    expect(wrapper, 'icon renders into the start slot').to.exist;
    expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
    expect(wrapper.hasAttribute('inert'), 'inert, so it cannot take focus').to.equal(true);
    expect(wrapper.querySelector('#combo-icon'), 'the icon content itself is present').to.exist;
  });
});

describe("'combobox' debounce", () => {
  const debouncedCombobox: LyraFilterBarFilterDefinition[] = [
    {
      filterId: 'tags',
      label: 'Tags',
      type: 'combobox',
      multiple: true,
      debounce: 60,
      options: [
        { value: 'urgent', label: 'Urgent' },
        { value: 'billing', label: 'Billing' },
      ],
    },
  ];

  function comboControl(el: LyraFilterBar): HTMLElement & { value: string[] } {
    return control(el, 'tags') as HTMLElement & { value: string[] };
  }

  it('coalesces rapid selection changes into a single delayed lr-input carrying the final value', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCombobox}></lr-filter-bar>`
    );
    const collected: string[][] = [];
    el.addEventListener('lr-input', (e) =>
      collected.push([...((e as CustomEvent<LyraFilterBarInputDetail>).detail.value['tags'] as string[])])
    );

    const combo = comboControl(el);
    combo.value = ['urgent'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(collected, 'nothing committed while the debounce is still in flight').to.deep.equal([]);
    expect(el.value).to.deep.equal({});

    combo.value = ['urgent', 'billing'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(collected).to.deep.equal([]);

    await waitUntil(() => collected.length > 0, 'the debounced commit lands', { timeout: 2000 });
    expect(collected).to.deep.equal([['urgent', 'billing']]);
    expect(el.value).to.deep.equal({ tags: ['urgent', 'billing'] });
  });

  it(
    'renders the pending selection instead of the stale committed value across an unrelated re-render',
    async () => {
      const el = await fixture<LyraFilterBar>(
        html`<lr-filter-bar .filters=${debouncedCombobox}></lr-filter-bar>`
      );
      const combo = comboControl(el);
      combo.value = ['urgent'];
      combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.value).to.deep.equal({});

      // Any unrelated state change re-renders the whole bar while the debounce is still pending; a
      // naively controlled `.value=` binding would push the stale (empty) committed value back into
      // the composed control, wiping out the user's own in-progress pick.
      el.loading = true;
      await el.updateComplete;

      expect(
        comboControl(el).value,
        "the pending pick must not be reverted to the stale committed value"
      ).to.deep.equal(['urgent']);
    }
  );

  it("flushes a pending combobox debounce on the control's own focusout", async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCombobox}></lr-filter-bar>`
    );
    const combo = comboControl(el);
    combo.value = ['urgent'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal({});

    const promise = oneEvent(el, 'lr-input');
    combo.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.value['tags']).to.deep.equal(['urgent']);
  });

  it("cancels a pending combobox debounce on reset(), so the stale pick never overwrites the reset", async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCombobox}></lr-filter-bar>`
    );
    const combo = comboControl(el);
    combo.value = ['urgent'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;

    let inputs = 0;
    el.addEventListener('lr-input', () => (inputs += 1));
    el.reset();
    // wait-reason: negative assertion: a cancelled debounce must not emit past its window
    await aTimeout(120);

    expect(el.value).to.deep.equal({});
    expect(inputs, 'only the reset itself emitted').to.equal(1);
  });

  it('cancels a pending combobox debounce when its chip is removed, so the stale pick never overwrites the removal', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCombobox} .value=${{ tags: ['urgent'] }}></lr-filter-bar>`
    );
    const combo = comboControl(el);
    combo.value = ['urgent', 'billing'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    // Still the pre-debounce committed value -- the pick above is only pending.
    expect(el.value).to.deep.equal({ tags: ['urgent'] });

    let inputs = 0;
    el.addEventListener('lr-input', () => (inputs += 1));
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(Object.hasOwn(el.value, 'tags'), 'the chip removal itself must clear tags').to.equal(false);
    expect(inputs, 'only the chip removal itself emitted so far').to.equal(1);

    // wait-reason: negative assertion: a leaked debounce timer must not emit past its window
    await aTimeout(120); // well past the 60ms debounce window
    expect(inputs, 'a leaked debounce timer must not re-emit lr-input after the chip removal').to.equal(1);
    expect(Object.hasOwn(el.value, 'tags'), 'the stale pending pick must not resurrect tags').to.equal(false);
  });

  it('cancels a pending combobox debounce on disconnect, so a detached bar never emits after teardown', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCombobox}></lr-filter-bar>`
    );
    const combo = comboControl(el);
    let fired = false;
    el.addEventListener('lr-input', () => (fired = true));
    combo.value = ['urgent'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal({});

    el.remove();
    // wait-reason: negative assertion: a leaked debounce timer must not emit after disconnect
    await aTimeout(120); // well past the 60ms debounce window
    expect(fired, 'a leaked debounce timer must not emit lr-input after disconnect').to.be.false;
    expect(el.value).to.deep.equal({});
  });
});

describe("'custom' debounce", () => {
  function debouncedCustomFilters(delay: number): LyraFilterBarFilterDefinition[] {
    return [
      {
        filterId: 'q',
        label: 'Query',
        type: 'custom',
        debounce: delay,
        custom: {
          adapter: {
            valueFromEvent: (event) => (event.target as HTMLInputElement).value,
            clearValue: '',
          },
          render: (context) => html`<input
            aria-label=${context.label}
            .value=${typeof context.value === 'string' ? context.value : ''}
            @change=${context.onValueChange}
            @focusout=${context.onFocusout}
          />`,
        },
      },
    ];
  }

  function customInput(el: LyraFilterBar): HTMLInputElement {
    return control(el, 'q').querySelector('input') as HTMLInputElement;
  }

  it('coalesces rapid custom-control commits into a single delayed lr-input carrying the final value', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCustomFilters(60)}></lr-filter-bar>`
    );
    const collected: string[] = [];
    el.addEventListener('lr-input', (e) =>
      collected.push((e as CustomEvent<LyraFilterBarInputDetail>).detail.value['q'] as string)
    );

    const input = customInput(el);
    input.value = 'sev';
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(collected, 'nothing committed while the debounce is still in flight').to.deep.equal([]);
    expect(el.value).to.deep.equal({});

    input.value = 'sev1';
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(collected).to.deep.equal([]);

    await waitUntil(() => collected.length > 0, 'the debounced commit lands', { timeout: 2000 });
    expect(collected).to.deep.equal(['sev1']);
    expect(el.value).to.deep.equal({ q: 'sev1' });
  });

  it(
    'passes the pending value, not the stale committed one, into context.value across an unrelated re-render',
    async () => {
      const seen: unknown[] = [];
      const filters: LyraFilterBarFilterDefinition[] = [
        {
          filterId: 'q',
          label: 'Query',
          type: 'custom',
          debounce: 60,
          custom: {
            adapter: {
              valueFromEvent: (event) => (event.target as HTMLInputElement).value,
              clearValue: '',
            },
            render: (context) => {
              seen.push(context.value);
              return html`<input
                aria-label=${context.label}
                .value=${typeof context.value === 'string' ? context.value : ''}
                @change=${context.onValueChange}
                @focusout=${context.onFocusout}
              />`;
            },
          },
        },
      ];
      const el = await fixture<LyraFilterBar>(
        html`<lr-filter-bar .filters=${filters} .value=${{ q: 'initial' }}></lr-filter-bar>`
      );
      const input = control(el, 'q').querySelector('input') as HTMLInputElement;
      seen.length = 0;

      input.value = 'sev1';
      input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.value).to.deep.equal({ q: 'initial' });

      // Any unrelated state change re-renders the whole bar while the debounce is still pending; a
      // naively controlled context.value would carry the stale committed value back into the
      // custom renderer, wiping out the user's own in-progress edit.
      el.loading = true;
      await el.updateComplete;

      expect(
        seen.at(-1),
        'the pending edit must reach context.value, not the stale committed one'
      ).to.equal('sev1');
    }
  );

  it("flushes a pending custom debounce on the control's own focusout", async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCustomFilters(60)}></lr-filter-bar>`
    );
    const input = customInput(el);
    input.value = 'sev';
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal({});

    const promise = oneEvent(el, 'lr-input');
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    const ev = (await promise) as CustomEvent<LyraFilterBarInputDetail>;
    expect(ev.detail.value['q']).to.equal('sev');
  });

  it("cancels a pending custom debounce on reset(), so the stale edit never overwrites the reset", async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCustomFilters(60)}></lr-filter-bar>`
    );
    const input = customInput(el);
    input.value = 'sev';
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;

    let inputs = 0;
    el.addEventListener('lr-input', () => (inputs += 1));
    el.reset();
    // wait-reason: negative assertion: a cancelled debounce must not emit past its window
    await aTimeout(120);

    expect(el.value).to.deep.equal({});
    expect(inputs, 'only the reset itself emitted').to.equal(1);
  });

  it('cancels a pending custom debounce when its chip is removed, so the stale edit never overwrites the removal', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCustomFilters(60)} .value=${{ q: 'sev' }}></lr-filter-bar>`
    );
    const input = customInput(el);
    input.value = 'sev1';
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    // Still the pre-debounce committed value -- the edit above is only pending.
    expect(el.value).to.deep.equal({ q: 'sev' });

    let inputs = 0;
    el.addEventListener('lr-input', () => (inputs += 1));
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(Object.hasOwn(el.value, 'q'), 'the chip removal itself must clear q').to.equal(false);
    expect(inputs, 'only the chip removal itself emitted so far').to.equal(1);

    // wait-reason: negative assertion: a leaked debounce timer must not emit past its window
    await aTimeout(120); // well past the 60ms debounce window
    expect(inputs, 'a leaked debounce timer must not re-emit lr-input after the chip removal').to.equal(1);
    expect(Object.hasOwn(el.value, 'q'), 'the stale pending edit must not resurrect q').to.equal(false);
  });

  it('cancels a pending custom debounce on disconnect, so a detached bar never emits after teardown', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${debouncedCustomFilters(60)}></lr-filter-bar>`
    );
    const input = customInput(el);
    let fired = false;
    el.addEventListener('lr-input', () => (fired = true));
    input.value = 'sev';
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.deep.equal({});

    el.remove();
    // wait-reason: negative assertion: a leaked debounce timer must not emit after disconnect
    await aTimeout(120); // well past the 60ms debounce window
    expect(fired, 'a leaked debounce timer must not emit lr-input after disconnect').to.be.false;
    expect(el.value).to.deep.equal({});
  });
});

describe("lr-filter-bar contains its composed controls' lr-activate", () => {
  const containmentCase = async (
    filterId: "status" | "tags",
    selected: string,
    // A single-select repeat pick moves nothing; the multiple combobox toggles the row back off,
    // which is a real change and does reach the bar's own `lr-input`.
    expectedBarInputs: number
  ): Promise<void> => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    );
    el.value =
      filterId === "status" ? { status: selected } : { tags: [selected] };
    await el.updateComplete;
    const child = control(el, filterId) as HTMLElement & {
      open: boolean;
      readonly updateComplete: Promise<boolean>;
    };
    child.open = true;
    await child.updateComplete;
    await nextFrame();
    const row = child.shadowRoot!.querySelector<HTMLElement>(
      `[part="option"][data-value="${selected}"]`
    );
    expect(row, `the ${filterId} control renders the already-picked row`).to
      .exist;

    let escaped = 0;
    let onChild = 0;
    let barInputs = 0;
    const escapedListener = (): void => {
      escaped += 1;
    };
    // Added AFTER the template's own `@lr-activate` binding, on the same node: `stopPropagation()`
    // does not silence a same-node listener, so this proves the child really emitted rather than
    // the assertion passing because nothing fired at all.
    const childListener = (): void => {
      onChild += 1;
    };
    const barListener = (): void => {
      barInputs += 1;
    };
    document.addEventListener("lr-activate", escapedListener);
    child.addEventListener("lr-activate", childListener);
    el.addEventListener("lr-input", barListener);
    try {
      row!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", escapedListener);
      child.removeEventListener("lr-activate", childListener);
      el.removeEventListener("lr-input", barListener);
    }

    expect(
      onChild,
      `the composed ${filterId} control did report the repeat pick`
    ).to.equal(1);
    expect(
      barInputs,
      "the bar's own lr-input still reports exactly its documented value moves"
    ).to.equal(expectedBarInputs);
    expect(
      escaped,
      "this bar's documented surface is its own lr-input/lr-change; the child's raw event never escapes"
    ).to.equal(0);
  };

  it("swallows lr-activate from the composed lr-select, like lr-input/lr-change", async () => {
    await containmentCase("status", "open", 0);
  });

  it("swallows lr-activate from the composed lr-combobox, like lr-input/lr-change", async () => {
    await containmentCase("tags", "urgent", 1);
  });
});

describe('definition passthrough completeness (select/date adornment, empty-text, search-text)', () => {
  it('forwards emptyText to the composed lr-combobox, and leaves it unset otherwise (unset-regression)', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'tags',
          label: 'Tags',
          type: 'combobox',
          emptyText: 'No matching tags',
          options: [{ value: 'urgent', label: 'Urgent' }],
        },
        {
          filterId: 'plain',
          label: 'Plain',
          type: 'combobox',
          options: [{ value: 'a', label: 'A' }],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const combo = control(el, 'tags') as HTMLElement & { emptyText?: string };
    expect(combo.emptyText).to.equal('No matching tags');

    const plain = control(el, 'plain') as HTMLElement & { emptyText?: string };
    expect(plain.emptyText, 'an undeclared emptyText stays the control default').to.equal(
      undefined
    );
  });

  it("forwards an option's searchText to <lr-option search-text> for select and combobox", async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { value: 'open', label: 'Open', searchText: 'open unresolved active' },
            { value: 'closed', label: 'Closed' },
          ],
        },
        {
          filterId: 'tags',
          label: 'Tags',
          type: 'combobox',
          options: [{ value: 'urgent', label: 'Urgent', searchText: 'urgent p1 sev1' }],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const selectOptions = [...control(el, 'status').querySelectorAll('lr-option')];
    expect(selectOptions[0]!.getAttribute('search-text')).to.equal('open unresolved active');
    expect(
      selectOptions[1]!.hasAttribute('search-text'),
      'an option with no searchText gets no attribute (unset-regression)'
    ).to.equal(false);

    const comboOption = control(el, 'tags').querySelector('lr-option')!;
    expect(comboOption.getAttribute('search-text')).to.equal('urgent p1 sev1');
  });

  it("forwards an option's disabled to <lr-option disabled> for select and combobox (unset-regression)", async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { value: 'open', label: 'Open' },
            { value: 'archived', label: 'Archived', disabled: true },
          ],
        },
        {
          filterId: 'tags',
          label: 'Tags',
          type: 'combobox',
          options: [
            { value: 'urgent', label: 'Urgent' },
            { value: 'legacy', label: 'Legacy', disabled: true },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const selectOptions = [...control(el, 'status').querySelectorAll<HTMLElement & { disabled: boolean }>('lr-option')];
    expect(
      selectOptions.map((option) => option.disabled),
      'an option with no disabled field renders exactly as before this field existed'
    ).to.deep.equal([false, true]);

    const comboOptions = [...control(el, 'tags').querySelectorAll<HTMLElement & { disabled: boolean }>('lr-option')];
    expect(comboOptions.map((option) => option.disabled)).to.deep.equal([false, true]);
  });

  it('never invokes an accessor-backed option disabled, and never treats it as disabled', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    let reads = 0;
    const hostile: Record<string, unknown> = { value: 'a', label: 'Alpha' };
    Object.defineProperty(hostile, 'disabled', {
      get() {
        reads += 1;
        return true;
      },
      enumerable: true,
      configurable: true,
    });
    el.filters = [
      { filterId: 'status', label: 'Status', type: 'select', options: [hostile, { value: 'b', label: 'Beta' }] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    await el.updateComplete;

    expect(reads, 'the getter is never invoked').to.equal(0);
    const options = [...control(el, 'status').querySelectorAll<HTMLElement & { disabled: boolean }>('lr-option')];
    expect(
      options.map((option) => option.disabled),
      'the entry survives as an ordinary, non-disabled option'
    ).to.deep.equal([false, false]);
  });

  it("forwards an option's disabled to the composed lr-dropdown-item for a 'checkbox-menu' filter", async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'teams',
          label: 'Teams',
          type: 'checkbox-menu',
          options: [
            { value: 'core', label: 'Core' },
            { value: 'archived', label: 'Archived', disabled: true },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const rows = [
      ...control(el, 'teams').querySelectorAll<HTMLElement & { disabled: boolean; select: () => void }>(
        'lr-dropdown-item'
      ),
    ];
    expect(rows.map((row) => row.disabled)).to.deep.equal([false, true]);

    const before = el.value['teams'];
    rows[1]!.select();
    await el.updateComplete;
    expect(el.value['teams'], 'a disabled row cannot be toggled').to.equal(before);
  });

  it("matches a 'combobox' filter's option on its searchText, which a 'select' filter ignores", async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'tags',
          label: 'Tags',
          type: 'combobox',
          options: [
            { value: 'urgent', label: 'Urgent', searchText: 'sev1 production outage' },
            { value: 'billing', label: 'Billing' },
          ],
        },
        // Two identical selects, because a select's type-ahead buffer accumulates across
        // keystrokes until its own reset timer fires -- typing the negative case and then the
        // positive case into ONE control would search for "zecl".
        {
          filterId: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { value: 'open', label: 'Open', searchText: 'zebra' },
            { value: 'closed', label: 'Closed' },
          ],
        },
        {
          filterId: 'status2',
          label: 'Status again',
          type: 'select',
          options: [
            { value: 'open', label: 'Open', searchText: 'zebra' },
            { value: 'closed', label: 'Closed' },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    // Behavioural, not attribute-presence: typing a token that appears in no label still narrows
    // the combobox to the row whose searchText carries it.
    const combo = control(el, 'tags') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<unknown>;
    };
    combo.open = true;
    await combo.updateComplete;
    const query = combo.shadowRoot!.querySelector(
      '[part="combobox-input"]'
    ) as HTMLInputElement;
    query.value = 'sev1';
    query.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        data: 'sev1',
        inputType: 'insertText',
      })
    );
    await combo.updateComplete;
    expect(
      [...combo.shadowRoot!.querySelectorAll('[part="option"]')].map((row) =>
        row.textContent!.trim()
      ),
      'searchText alone matched the row'
    ).to.deep.equal(['Urgent']);

    // The select does NOT read it -- its listbox type-ahead matches the option label alone. Typing
    // the searchText commits nothing; typing the label prefix commits. This is the behaviour
    // LyraFilterBarOption.searchText's own doc now scopes the property to.
    const press = (filterId: string, keys: readonly string[]): void => {
      const trigger = control(el, filterId).shadowRoot!.querySelector(
        '[part~="trigger"]'
      ) as HTMLElement;
      for (const key of keys) {
        trigger.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true })
        );
      }
    };

    press('status', ['z', 'e']);
    await el.updateComplete;
    expect(
      Object.prototype.hasOwnProperty.call(el.value, 'status'),
      "the select's closed type-ahead never consulted search-text"
    ).to.equal(false);

    press('status2', ['c', 'l']);
    await el.updateComplete;
    expect(el.value['status2'], 'the same type-ahead does match on the label').to.equal('closed');
  });

  it('forwards clearable/size/icon to the composed lr-select', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'status',
          label: 'Status',
          type: 'select',
          clearable: true,
          size: 'l',
          icon: html`<span id="select-icon">*</span>`,
          options: [{ value: 'open', label: 'Open' }],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);
    const select = control(el, 'status') as HTMLElement & {
      clearable: boolean;
      size: string;
    };

    expect(select.clearable).to.equal(true);
    expect(select.size).to.equal('l');
    const wrapper = select.querySelector('[slot="start"]') as HTMLElement | null;
    expect(wrapper !== null, 'icon renders into the start slot').to.be.true;
    expect(wrapper!.getAttribute('aria-hidden')).to.equal('true');
    expect(wrapper!.hasAttribute('inert'), 'inert, so it cannot take focus').to.equal(true);
    expect(
      wrapper!.querySelector('#select-icon') !== null,
      'the icon content itself is present'
    ).to.be.true;
  });

  it("forwards clearable (as lr-date-input's with-clear)/size/icon to the composed lr-date-input", async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'created',
          label: 'Created',
          type: 'date',
          clearable: true,
          size: 's',
          icon: html`<span id="date-icon">*</span>`,
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);
    const dateInput = control(el, 'created') as HTMLElement & {
      withClear: boolean;
      size: string;
    };

    expect(dateInput.withClear).to.equal(true);
    expect(dateInput.size).to.equal('s');
    const wrapper = dateInput.querySelector('[slot="start"]') as HTMLElement | null;
    expect(wrapper !== null, 'icon renders into the start slot').to.be.true;
    expect(wrapper!.hasAttribute('inert')).to.equal(true);
    expect(
      wrapper!.querySelector('#date-icon') !== null,
      'the icon content itself is present'
    ).to.be.true;
  });

  it('leaves select/date at their own defaults when the new passthrough fields are unset (unset-regression)', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    );
    const select = control(el, 'status') as HTMLElement & {
      clearable: boolean;
      size: string;
    };
    expect(select.clearable).to.equal(false);
    expect(select.size).to.equal('m');
    expect(select.querySelector('[slot="start"]') === null, 'no adornment').to.be.true;

    const dateInput = control(el, 'created') as HTMLElement & {
      withClear: boolean;
      size: string;
    };
    expect(dateInput.withClear).to.equal(false);
    expect(dateInput.size).to.equal('m');
    expect(dateInput.querySelector('[slot="start"]') === null, 'no adornment').to.be.true;
  });
});

describe('unset catalog-aware filters render their placeholder, never "not in catalog" (regression)', () => {
  it('renders the declared placeholder, not the not-in-catalog badge, for an unset select filter', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'status',
          label: 'Status',
          type: 'select',
          placeholder: 'Any status',
          options: [
            { value: 'open', label: 'Open' },
            { value: 'closed', label: 'Closed' },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const select = control(el, 'status') as HTMLElement & {
      value: string;
      shadowRoot: ShadowRoot;
    };
    const displayInput = select.shadowRoot.querySelector('[part="display-input"]') as HTMLElement;
    expect(
      displayInput.hasAttribute('data-unknown-value'),
      'an unset filter must never commit "" as a real (if unmatched) value'
    ).to.equal(false);
    expect(
      displayInput.querySelector('[part="unknown-value"]') === null,
      'no not-in-catalog badge'
    ).to.equal(true);
    expect(displayInput.textContent!.trim()).to.equal('Any status');
  });

  it('renders the declared placeholder, not the not-in-catalog badge, for an unset single-value combobox filter', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'owner',
          label: 'Owner',
          type: 'combobox',
          placeholder: 'Any owner',
          options: [
            { value: 'ada', label: 'Ada' },
            { value: 'grace', label: 'Grace' },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const combo = control(el, 'owner') as HTMLElement & { shadowRoot: ShadowRoot };
    const input = combo.shadowRoot.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(
      input.hasAttribute('data-unknown-value'),
      'an unset single-value combobox filter must never commit "" as a real value either'
    ).to.equal(false);
    expect(
      combo.shadowRoot.querySelector('[part="unknown-value"]') === null,
      'no not-in-catalog badge'
    ).to.equal(true);
    expect(input.placeholder).to.equal('Any owner');
  });

  it('a multi-select combobox filter is unaffected (unset-regression): still renders no tags', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'tags',
          label: 'Tags',
          type: 'combobox',
          multiple: true,
          options: [{ value: 'urgent', label: 'Urgent' }],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);

    const combo = control(el, 'tags') as HTMLElement & { value: readonly string[] };
    expect(combo.value).to.deep.equal([]);
  });

  it('still commits and displays a genuinely selected value for select and combobox', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { value: 'open', label: 'Open' },
            { value: 'closed', label: 'Closed' },
          ],
        },
        {
          filterId: 'owner',
          label: 'Owner',
          type: 'combobox',
          options: [
            { value: 'ada', label: 'Ada' },
            { value: 'grace', label: 'Grace' },
          ],
        },
      ] as LyraFilterBarFilterDefinition[]}
      .value=${{ status: 'closed', owner: 'ada' }}
    ></lr-filter-bar>`);

    const select = control(el, 'status') as HTMLElement & { value: string };
    expect(select.value).to.equal('closed');
    const combo = control(el, 'owner') as HTMLElement & { value: string };
    expect(combo.value).to.equal('ada');
  });
});

describe('labelVisibility', () => {
  const labelRoutedFilters = (
    labelVisibility: 'visible' | 'hidden' | undefined
  ): LyraFilterBarFilterDefinition[] =>
    [
      {
        filterId: 'q',
        label: 'Search issues',
        type: 'text',
        ...(labelVisibility ? { labelVisibility } : {}),
      },
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        options: [{ value: 'urgent', label: 'Urgent' }],
        ...(labelVisibility ? { labelVisibility } : {}),
      },
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        options: [{ value: 'open', label: 'Open' }],
        ...(labelVisibility ? { labelVisibility } : {}),
      },
      {
        filterId: 'created',
        label: 'Created',
        type: 'date',
        ...(labelVisibility ? { labelVisibility } : {}),
      },
    ] as LyraFilterBarFilterDefinition[];

  it("routes label to the composed control's own aria-label and placeholder when hidden", async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${labelRoutedFilters('hidden')}></lr-filter-bar>`
    );

    for (const [filterId, label] of [
      ['q', 'Search issues'],
      ['tags', 'Tags'],
      ['status', 'Status'],
      ['created', 'Created'],
    ] as const) {
      const composed = control(el, filterId) as HTMLElement & { label: string };
      expect(composed.label, `${filterId} renders no visible label`).to.equal('');
      expect(
        composed.getAttribute('aria-label'),
        `${filterId} keeps its accessible name`
      ).to.equal(label);
      expect(
        composed.getAttribute('placeholder'),
        `${filterId} falls back to the label as placeholder`
      ).to.equal(label);
    }
  });

  it('keeps a declared placeholder instead of the label fallback while hidden', async () => {
    const filters = [
      {
        filterId: 'q',
        label: 'Search issues',
        placeholder: 'Type to search…',
        type: 'text',
        labelVisibility: 'hidden',
      },
    ] as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    const input = control(el, 'q') as HTMLElement & { label: string };
    expect(input.getAttribute('placeholder')).to.equal('Type to search…');
    expect(input.getAttribute('aria-label')).to.equal('Search issues');
  });

  it('keeps the visible label and adds no aria-label when unset or "visible" (unset-regression)', async () => {
    for (const visibility of [undefined, 'visible'] as const) {
      const el = await fixture<LyraFilterBar>(
        html`<lr-filter-bar .filters=${labelRoutedFilters(visibility)}></lr-filter-bar>`
      );
      for (const [filterId, label] of [
        ['q', 'Search issues'],
        ['tags', 'Tags'],
        ['status', 'Status'],
        ['created', 'Created'],
      ] as const) {
        const composed = control(el, filterId) as HTMLElement & { label: string };
        expect(composed.label, `${filterId} keeps its visible label`).to.equal(label);
        expect(
          composed.hasAttribute('aria-label'),
          `${filterId} adds no aria-label`
        ).to.equal(false);
        expect(composed.getAttribute('placeholder'), `${filterId} placeholder`).to.equal('');
      }
    }
  });

  // 'checkbox-menu' is the one type whose labelVisibility routing is hand-rolled rather than
  // delegated to a composed control -- its trigger is an <lr-button>, not a field -- so it gets its
  // own set case AND its own unset-regression case here.
  const teamMenu = (extra: Record<string, unknown>): LyraFilterBarFilterDefinition[] =>
    [
      {
        filterId: 'teams',
        label: 'Teams',
        type: 'checkbox-menu',
        options: [
          { value: 'core', label: 'Core' },
          { value: 'design', label: 'Design' },
        ],
        ...extra,
      },
    ] as LyraFilterBarFilterDefinition[];

  /** Every text run the trigger slots, in order. Kept as separate entries rather than one
   *  whitespace-normalised string: lr-button sets no `aria-label` of its own, so the internal
   *  button's accessible name is computed from exactly this sequence, and a duplicated run is only
   *  visible before the sequence is joined. */
  const triggerRuns = async (
    filters: LyraFilterBarFilterDefinition[],
    value: Record<string, readonly string[]> = {}
  ): Promise<string[]> => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters} .value=${value}></lr-filter-bar>`
    );
    const trigger = control(el, 'teams').querySelector('lr-button') as HTMLElement;
    return [...trigger.children]
      .filter((child) => child.getAttribute('slot') === null)
      .map((child) => child.textContent!.trim());
  };

  it("names a hidden-label 'checkbox-menu' trigger exactly once", async () => {
    // Hidden with no declared placeholder: labelRouting falls the label through to the summary, so
    // the screen-reader-only label run is dropped rather than making the name read "Teams Teams".
    expect(await triggerRuns(teamMenu({ labelVisibility: 'hidden' }))).to.deep.equal(['Teams']);
    // A declared placeholder brings the label run back -- it now adds a name the summary lacks.
    expect(
      await triggerRuns(teamMenu({ labelVisibility: 'hidden', placeholder: 'Any team' }))
    ).to.deep.equal(['Teams', 'Any team']);
    // So does a selection, for the same reason.
    expect(
      await triggerRuns(teamMenu({ labelVisibility: 'hidden' }), { teams: ['core', 'design'] })
    ).to.deep.equal(['Teams', 'Core and Design']);
  });

  it("visually hides, never removes, a hidden 'checkbox-menu' label run", async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar
        .filters=${teamMenu({ labelVisibility: 'hidden', placeholder: 'Any team' })}
      ></lr-filter-bar>`
    );
    const label = el.shadowRoot!.querySelector('[part="filter-control-label"]') as HTMLElement;
    expect(label.textContent!.trim(), 'the name survives').to.equal('Teams');
    // Rendered result, not stylesheet text: clipped to the sr-only 1px box, not display: none.
    expect(Math.round(label.getBoundingClientRect().width)).to.equal(1);
    const summary = el.shadowRoot!.querySelector('[part="filter-control-input"]') as HTMLElement;
    expect(summary.getBoundingClientRect().width).to.be.greaterThan(1);
  });

  it("keeps a visible 'checkbox-menu' label and adds no duplicate run when unset (unset-regression)", async () => {
    for (const visibility of [undefined, 'visible'] as const) {
      const extra = visibility ? { labelVisibility: visibility } : {};
      expect(await triggerRuns(teamMenu(extra))).to.deep.equal(['Teams']);
      expect(await triggerRuns(teamMenu(extra), { teams: ['core'] })).to.deep.equal([
        'Teams',
        'Core',
      ]);
      const el = await fixture<LyraFilterBar>(
        html`<lr-filter-bar .filters=${teamMenu(extra)}></lr-filter-bar>`
      );
      const label = el.shadowRoot!.querySelector('[part="filter-control-label"]') as HTMLElement;
      expect(
        label.getBoundingClientRect().width,
        'the label is a real visible run, not the sr-only box'
      ).to.be.greaterThan(1);
    }
  });

  it("clips a touched-and-required 'checkbox-menu' trigger's inline error to the shared sr-only geometry, keeping the text in the DOM", async () => {
    // Regression test for the sr-only class rendering as ordinary visible text: composing the
    // shared `srOnly` export into filter-bar's own `static override styles` is what actually
    // clips this span -- the class name alone does nothing (see check-visually-hidden.mjs).
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamMenu({ required: true })}></lr-filter-bar>`
    );
    const trigger = control(el, 'teams').querySelector('lr-button') as HTMLElement;
    expect(
      trigger.querySelectorAll('.sr-only').length,
      'no inline error until the field is touched'
    ).to.equal(0);

    control(el, 'teams').dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, composed: true })
    );
    await el.updateComplete;

    const errorSpans = trigger.querySelectorAll('.sr-only');
    expect(errorSpans.length, 'the touched-required error renders exactly one sr-only span').to.equal(1);
    const errorSpan = errorSpans[0] as HTMLElement;
    expect(errorSpan.textContent, 'the accessible error text is still present in the DOM').to.equal(
      'This field is required.'
    );
    const computed = getComputedStyle(errorSpan);
    expect(computed.position).to.equal('absolute');
    expect(computed.clipPath).to.not.equal('none');
    expect(errorSpan.getBoundingClientRect().width).to.be.at.most(1);
  });
});

describe("labelVisibility: 'auto'", () => {
  /** Above this the bar is wide enough for stacked labels; below it an `'auto'` label clips. */
  const WIDE = '720px';
  const NARROW = '320px';

  const autoFilters = (
    labelVisibility: 'visible' | 'hidden' | 'auto' | undefined,
    label = 'Search issues'
  ): LyraFilterBarFilterDefinition[] =>
    [
      {
        filterId: 'q',
        label,
        type: 'text',
        ...(labelVisibility ? { labelVisibility } : {}),
      },
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        options: [{ value: 'open', label: 'Open' }],
        ...(labelVisibility ? { labelVisibility } : {}),
      },
    ] as LyraFilterBarFilterDefinition[];

  /** Mounts the bar inside a fixed-width wrapper, so the container query reads a deterministic
   *  allocation instead of whatever the test page happens to be. */
  const mountAt = async (
    inlineSize: string,
    filters: LyraFilterBarFilterDefinition[],
    direction: 'ltr' | 'rtl' = 'ltr'
  ): Promise<LyraFilterBar> => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: ${inlineSize};">
        <lr-filter-bar style="inline-size: 100%;" .filters=${filters}></lr-filter-bar>
      </div>
    `);
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;
    return el;
  };

  /** One composed control's own `<label>` element, inside ITS shadow root -- the node that both
   *  paints the visible label and supplies the control's accessible name. */
  const composedLabel = async (el: LyraFilterBar, filterId: string): Promise<HTMLElement> => {
    const composed = control(el, filterId) as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await composed.updateComplete;
    return composed.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
  };

  it('renders the label as ordinary visible text at a wide allocation', async () => {
    const el = await mountAt(WIDE, autoFilters('auto'));

    for (const [filterId, text] of [
      ['q', 'Search issues'],
      ['status', 'Status'],
    ] as const) {
      const label = await composedLabel(el, filterId);
      expect(label.textContent!.trim(), `${filterId} label text`).to.equal(text);
      expect(
        label.getBoundingClientRect().width,
        `${filterId} paints a real label run`
      ).to.be.greaterThan(1);
      expect(
        getComputedStyle(label).clipPath,
        `${filterId} is not clipped while the bar is wide`
      ).to.equal('none');
    }
  });

  it('visually hides -- never removes -- the label at a narrow allocation', async () => {
    const el = await mountAt(NARROW, autoFilters('auto'));

    for (const [filterId, text] of [
      ['q', 'Search issues'],
      ['status', 'Status'],
    ] as const) {
      const label = await composedLabel(el, filterId);
      const computed = getComputedStyle(label);
      expect(label.textContent!.trim(), `${filterId} keeps its text in the DOM`).to.equal(text);
      expect(
        Math.round(label.getBoundingClientRect().width),
        `${filterId} collapses to the hairline box`
      ).to.be.at.most(1);
      expect(computed.display, `${filterId} is clipped, not display: none`).to.not.equal('none');
      expect(
        computed.visibility,
        `${filterId} is clipped, not visibility: hidden`
      ).to.equal('visible');
      expect(computed.position, `${filterId} is taken out of flow`).to.equal('absolute');
      expect(computed.clipPath, `${filterId} is clipped`).to.not.equal('none');
      expect(
        control(el, filterId).hasAttribute('aria-label'),
        `${filterId} keeps its name on the label element, never duplicated onto the control`
      ).to.equal(false);
    }
  });

  it('keeps the accessible name identical at both allocations', async () => {
    const names: string[] = [];
    for (const size of [WIDE, NARROW]) {
      const el = await mountAt(size, autoFilters('auto'));
      const input = await nativeInput(el, 'q');
      expect(input.labels!.length, `the label still names the control at ${size}`).to.equal(1);
      names.push(input.labels![0]!.textContent!.trim());
    }
    expect(names[0]).to.equal('Search issues');
    expect(names[1], 'the narrow allocation changes nothing about the name').to.equal(names[0]);
  });

  it("leaves 'visible' and 'hidden' unaffected at both allocations", async () => {
    for (const size of [WIDE, NARROW]) {
      const visible = await mountAt(size, autoFilters('visible'));
      expect(
        (await composedLabel(visible, 'q')).getBoundingClientRect().width,
        `'visible' still paints its label at ${size}`
      ).to.be.greaterThan(1);

      const hidden = await mountAt(size, autoFilters('hidden'));
      const composed = control(hidden, 'q');
      expect(
        composed.getAttribute('aria-label'),
        `'hidden' still routes the label to aria-label at ${size}`
      ).to.equal('Search issues');
      expect(
        composed.getAttribute('placeholder'),
        `'hidden' still falls back to the label as placeholder at ${size}`
      ).to.equal('Search issues');
    }
  });

  it('leaves an unset labelVisibility behaving exactly like "visible" at both allocations (unset-regression)', async () => {
    for (const size of [WIDE, NARROW]) {
      const el = await mountAt(size, autoFilters(undefined));
      const label = await composedLabel(el, 'q');
      expect(
        label.getBoundingClientRect().width,
        `an unset filter still paints its label at ${size}`
      ).to.be.greaterThan(1);
      expect(control(el, 'q').hasAttribute('aria-label')).to.equal(false);
      expect(
        control(el, 'q').hasAttribute('data-label-auto'),
        `an unset filter renders no label-auto hook at ${size}`
      ).to.equal(false);
    }
  });

  it("clips a 'checkbox-menu' trigger's own label run at a narrow allocation only", async () => {
    const teams = [
      {
        filterId: 'teams',
        label: 'Teams',
        type: 'checkbox-menu',
        labelVisibility: 'auto',
        options: [{ value: 'core', label: 'Core' }],
      },
    ] as LyraFilterBarFilterDefinition[];

    const wide = await mountAt(WIDE, teams);
    const wideLabel = wide.shadowRoot!.querySelector(
      '[part="filter-control-label"]'
    ) as HTMLElement;
    expect(wideLabel.textContent!.trim()).to.equal('Teams');
    expect(wideLabel.getBoundingClientRect().width).to.be.greaterThan(1);

    const narrow = await mountAt(NARROW, teams);
    const narrowLabel = narrow.shadowRoot!.querySelector(
      '[part="filter-control-label"]'
    ) as HTMLElement;
    expect(narrowLabel.textContent!.trim(), 'the trigger keeps its name').to.equal('Teams');
    expect(Math.round(narrowLabel.getBoundingClientRect().width)).to.be.at.most(1);
    expect(getComputedStyle(narrowLabel).clipPath).to.not.equal('none');
  });

  it('contains a long auto-hidden label inside a 320px allocation', async () => {
    const longLabel = 'FilterLabelWithNoBreakOpportunityAnywhere'.repeat(6);
    const el = await mountAt(NARROW, autoFilters('auto', longLabel));
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    expect(Math.round((await composedLabel(el, 'q')).getBoundingClientRect().width)).to.be.at.most(
      1
    );
    expect(el.scrollWidth).to.be.at.most(el.clientWidth);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth);
  });

  it('clips an auto label the same way under dir="rtl"', async () => {
    const el = await mountAt(NARROW, autoFilters('auto'), 'rtl');
    const label = await composedLabel(el, 'q');

    expect(getComputedStyle(label).direction).to.equal('rtl');
    expect(label.textContent!.trim()).to.equal('Search issues');
    expect(Math.round(label.getBoundingClientRect().width)).to.be.at.most(1);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth);
  });

  it('is accessible with an auto-labelled filter at both a wide and a narrow allocation', async () => {
    for (const size of [WIDE, NARROW]) {
      const el = await mountAt(size, autoFilters('auto'));
      el.value = { q: 'timeout', status: 'open' };
      await el.updateComplete;
      const label = await composedLabel(el, 'q');
      expect(label.textContent!.trim(), `the auto label rendered at ${size}`).to.equal(
        'Search issues'
      );
      expect(el.shadowRoot!.querySelectorAll('[part="chip"]').length).to.equal(2);
      await expect(el).to.be.accessible();
    }
  });
});

describe("'checkbox-menu' filter type", () => {
  const teamFilters: LyraFilterBarFilterDefinition[] = [
    {
      filterId: 'teams',
      label: 'Teams',
      type: 'checkbox-menu',
      options: [
        { value: 'core', label: 'Core' },
        { value: 'infra', label: 'Infra' },
        { value: 'design', label: 'Design' },
      ],
    },
  ];

  const menu = (
    el: LyraFilterBar
  ): HTMLElement & { open: boolean; size: string; updateComplete: Promise<unknown> } =>
    control(el, 'teams') as HTMLElement & {
      open: boolean;
      size: string;
      updateComplete: Promise<unknown>;
    };

  /** The genuinely focused node, following every shadow root -- the checklist's "activate from the
   *  element that actually has focus" requirement, not a node the test merely believes is focused. */
  const deepActive = (): HTMLElement => {
    let node: Element | null = document.activeElement;
    while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
    return node as HTMLElement;
  };

  const items = (
    el: LyraFilterBar
  ): (HTMLElement & { value: string; checked: boolean; select: () => void })[] =>
    [
      ...menu(el).querySelectorAll('lr-dropdown-item'),
    ] as unknown as (HTMLElement & {
      value: string;
      checked: boolean;
      select: () => void;
    })[];

  it('composes lr-dropdown with one role="menuitemcheckbox" row per option', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters}></lr-filter-bar>`
    );
    expect(menu(el).localName).to.equal('lr-dropdown');
    const rows = items(el);
    expect(rows.map((row) => row.value)).to.deep.equal(['core', 'infra', 'design']);
    expect(rows.map((row) => row.getAttribute('type'))).to.deep.equal([
      'checkbox',
      'checkbox',
      'checkbox',
    ]);
    expect(rows.map((row) => row.getAttribute('role'))).to.deep.equal([
      'menuitemcheckbox',
      'menuitemcheckbox',
      'menuitemcheckbox',
    ]);
    expect(rows.map((row) => row.textContent!.trim())).to.deep.equal([
      'Core',
      'Infra',
      'Design',
    ]);
  });

  it('commits a string[] and emits one lr-input carrying the whole value', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters}></lr-filter-bar>`
    );
    const listener = oneEvent(el, 'lr-input');
    items(el)[1]!.select();
    const event = (await listener) as CustomEvent<LyraFilterBarInputDetail>;

    expect(event.detail.filterId).to.equal('teams');
    expect(event.detail.value['teams']).to.deep.equal(['infra']);
    expect(el.value['teams']).to.deep.equal(['infra']);
  });

  it('accumulates and removes selections, staying controlled by value rather than self-toggling', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters}></lr-filter-bar>`
    );
    items(el)[0]!.select();
    await el.updateComplete;
    items(el)[2]!.select();
    await el.updateComplete;
    expect(el.value['teams']).to.deep.equal(['core', 'design']);
    expect(items(el).map((row) => row.checked)).to.deep.equal([true, false, true]);

    items(el)[0]!.select();
    await el.updateComplete;
    expect(el.value['teams']).to.deep.equal(['design']);
    expect(items(el).map((row) => row.checked)).to.deep.equal([false, false, true]);
  });

  it('ignores a toggle while disabled and leaves the rows unchecked', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar disabled .filters=${teamFilters}></lr-filter-bar>`
    );
    items(el)[0]!.select();
    await el.updateComplete;
    expect(Object.prototype.hasOwnProperty.call(el.value, 'teams')).to.equal(false);
    expect(items(el).map((row) => row.checked)).to.deep.equal([false, false, false]);
    expect(menu(el).hasAttribute('disabled'), 'the dropdown itself refuses to open').to.equal(
      true
    );
  });

  it('activates from the actually-focused row via the menu keyboard contract', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters}></lr-filter-bar>`
    );
    const trigger = menu(el).querySelector('lr-button') as HTMLElement;
    const shown = oneEvent(menu(el), 'lr-after-show');
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true })
    );
    await shown;
    expect(deepActive() === items(el)[0], 'keyboard open focuses the first menu row').to.equal(true);

    const press = (key: string): void => {
      const focused = deepActive();
      focused.dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          bubbles: true,
          composed: true,
          cancelable: true,
        })
      );
    };

    press('ArrowDown');
    await el.updateComplete;
    const focused = deepActive() as HTMLElement & { value?: string };
    expect(focused.localName, 'roving focus lands on a menu row').to.equal('lr-dropdown-item');
    const focusedValue = focused.value;

    press('Enter');
    await el.updateComplete;
    expect(
      el.value['teams'],
      'the row that actually had focus is the one that toggled'
    ).to.deep.equal([focusedValue]);
    expect(focusedValue, 'ArrowDown moved off the initially focused first row').to.equal('infra');
  });

  it('summarises the selection as chips and clears to an empty array on chip removal', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters} .value=${{ teams: ['core', 'design'] }}></lr-filter-bar>`
    );
    const chip = el.shadowRoot!.querySelector('[part="chip"]')!;
    expect(chip.textContent!.replace(/\s+/g, ' ').trim()).to.equal('Teams: Core and Design');

    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(Object.prototype.hasOwnProperty.call(el.value, 'teams')).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]').length).to.equal(0);
  });

  it('restores its defaultValue on reset()', async () => {
    const filters = [
      { ...(teamFilters[0] as object), defaultValue: ['core'] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters} .value=${{ teams: ['infra'] }}></lr-filter-bar>`
    );
    el.reset();
    await el.updateComplete;
    expect(el.value['teams']).to.deep.equal(['core']);
    expect(items(el).map((row) => row.checked)).to.deep.equal([true, false, false]);
  });

  it('participates in required validation and localizes its own error text', async () => {
    const filters = [
      { ...(teamFilters[0] as object), required: true },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar
        .filters=${filters}
        .strings=${{ fieldRequired: 'Pick at least one team.' }}
      ></lr-filter-bar>`
    );
    expect(el.checkValidity()).to.equal(false);
    el.reportValidity();
    await el.updateComplete;

    const error = el.shadowRoot!.querySelector('[part="filter-control-error"]');
    expect(error !== null, 'the inline error renders').to.be.true;
    expect(error!.textContent!.trim()).to.equal('Pick at least one team.');
  });

  it('renders a value that matches no declared option verbatim in its chip', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters} .value=${{ teams: ['retired-team'] }}></lr-filter-bar>`
    );
    const chip = el.shadowRoot!.querySelector('[part="chip"]')!;
    expect(chip.textContent!.replace(/\s+/g, ' ').trim()).to.equal('Teams: retired-team');
  });

  it('drops a checkbox-menu definition whose options are not an array', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    el.filters = [
      { filterId: 'teams', label: 'Teams', type: 'checkbox-menu' },
      { filterId: 'ok', label: 'Ok', type: 'checkbox-menu', options: [] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    await el.updateComplete;
    expect(el.filters.map((definition) => definition.filterId)).to.deep.equal(['ok']);
  });

  it('renders under dir="rtl" with logical layout and keeps activation working', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl">
        <lr-filter-bar .filters=${teamFilters}></lr-filter-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;
    expect(
      (el as unknown as { readonly effectiveDirection: string }).effectiveDirection
    ).to.equal('rtl');
    items(el)[0]!.select();
    await el.updateComplete;
    expect(el.value['teams']).to.deep.equal(['core']);
  });

  it('is accessible with the menu open and a selection applied', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters} .value=${{ teams: ['core'] }}></lr-filter-bar>`
    );
    const trigger = menu(el).querySelector('lr-button') as HTMLElement;
    trigger.click();
    await el.updateComplete;
    await menu(el).updateComplete;
    expect(menu(el).open, 'the menu is open for the audit').to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('forwards size and the inert adornment, and names the menu after the filter label', async () => {
    const filters = [
      {
        ...(teamFilters[0] as object),
        size: 's',
        icon: html`<span id="menu-icon">*</span>`,
      },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    const dropdown = menu(el) as HTMLElement & { size: string };
    expect(dropdown.size).to.equal('s');
    expect(dropdown.getAttribute('aria-label')).to.equal('Teams');
    const trigger = dropdown.querySelector('lr-button') as HTMLElement & { size: string };
    expect(trigger.size).to.equal('s');
    const wrapper = trigger.querySelector('[slot="start"]') as HTMLElement | null;
    expect(wrapper !== null, 'icon renders into the trigger start slot').to.be.true;
    expect(wrapper!.hasAttribute('inert')).to.equal(true);
  });

  it('never lets the composed menu events escape as the bar\'s own surface', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters}></lr-filter-bar>`
    );
    let escaped = 0;
    const listener = (): void => {
      escaped += 1;
    };
    el.addEventListener('lr-select', listener);
    el.addEventListener('lr-menu-item-change-request', listener);
    try {
      items(el)[0]!.select();
      await el.updateComplete;
    } finally {
      el.removeEventListener('lr-select', listener);
      el.removeEventListener('lr-menu-item-change-request', listener);
    }
    expect(escaped).to.equal(0);
    expect(el.value['teams']).to.deep.equal(['core']);
  });

  /** The trigger button, with its own render settled -- its label wrapper is what the two slotted
   *  runs are laid out inside. */
  const trigger = async (el: LyraFilterBar): Promise<HTMLElement> => {
    const button = menu(el).querySelector('lr-button') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await button.updateComplete;
    return button;
  };

  it('separates the label and the selection summary with a real rendered gap', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar
        .filters=${teamFilters}
        .value=${{ teams: ['core', 'design'] }}
      ></lr-filter-bar>`
    );
    const button = await trigger(el);
    // Rendered result, not stylesheet text. lr-button's own gap sits BETWEEN its start/label/end
    // wrappers, not inside the label, so without this the two runs paint as "TeamsCore and Design".
    const wrapper = getComputedStyle(
      button.shadowRoot!.querySelector('[part="label"]') as HTMLElement
    );
    expect(wrapper.display).to.equal('flex');
    expect(parseFloat(wrapper.columnGap)).to.be.greaterThan(0);

    const label = el.shadowRoot!.querySelector('[part="filter-control-label"]') as HTMLElement;
    const summary = el.shadowRoot!.querySelector('[part="filter-control-input"]') as HTMLElement;
    expect(label.textContent!.trim()).to.equal('Teams');
    expect(summary.textContent!.trim()).to.equal('Core and Design');
    expect(
      Math.round(summary.getBoundingClientRect().left - label.getBoundingClientRect().right),
      'the summary starts strictly after the label, never flush against it'
    ).to.be.greaterThan(0);
  });

  it('ellipsis-truncates an over-long selection summary instead of overflowing the trigger', async () => {
    const filters = [
      {
        ...(teamFilters[0] as object),
        options: [
          { value: 'core', label: 'Core platform and developer experience group' },
          { value: 'infra', label: 'Infrastructure reliability and capacity planning group' },
        ],
      },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar
        style="max-width: 12rem"
        .filters=${filters}
        .value=${{ teams: ['core', 'infra'] }}
      ></lr-filter-bar>`
    );
    await trigger(el);
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-control-label"]')!;
    const summary = el.shadowRoot!.querySelector('[part="filter-control-input"]') as HTMLElement;
    // overflow, text-overflow and min-inline-size are ALL ignored on a non-replaced inline box, so
    // the blockified computed display is the evidence that those declarations are not inert.
    expect(getComputedStyle(summary).display, 'blockified as a flex item').to.equal('block');
    expect(getComputedStyle(summary).textOverflow).to.equal('ellipsis');
    await waitUntil(
      () => summary.scrollWidth > summary.clientWidth,
      'the summary overflows its own box, so the ellipsis has something to hide'
    );
    for (const dir of ['ltr', 'rtl']) {
      el.dir = dir;
      expect(label.clientWidth).to.be.greaterThan(0);
      expect(label.scrollWidth, dir).to.equal(label.clientWidth);
      expect(summary.scrollWidth, dir).to.be.greaterThan(summary.clientWidth);
      const name = label.getBoundingClientRect();
      const value = summary.getBoundingClientRect();
      expect(dir === 'rtl' ? name.left - value.right : value.left - name.right).to.be.greaterThan(0);
    }
  });

  it('maps filter-control-field onto the frame that paints, not the chrome-less button host', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamFilters}></lr-filter-bar>`
    );
    const button = await trigger(el);
    expect(
      button.hasAttribute('part'),
      'no part name on the lr-button host -- it is inline-block and paints no chrome'
    ).to.equal(false);

    // The contract a consumer actually writes. Rendered result, not attribute text: the outer
    // ::part() rule has to reach the element inside lr-button that draws the field frame, the way
    // it reaches a select's trigger and an input's input-wrapper for every other filter type.
    const probe = document.createElement('style');
    probe.textContent =
      'lr-filter-bar::part(filter-control-field) { border-block-start: 7px dashed rgb(1, 2, 3); }';
    document.head.append(probe);
    try {
      const frame = button.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      expect(getComputedStyle(frame).borderBlockStartWidth).to.equal('7px');
    } finally {
      probe.remove();
    }
  });

  it("forwards the trigger's own start adornment wrapper as filter-control-start", async () => {
    const filters = [
      { ...(teamFilters[0] as object), icon: html`<span>*</span>` },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
    );
    const button = await trigger(el);
    const probe = document.createElement('style');
    probe.textContent = 'lr-filter-bar::part(filter-control-start) { padding-inline-start: 9px; }';
    document.head.append(probe);
    try {
      const wrapper = button.shadowRoot!.querySelector('[part~="start"]') as HTMLElement;
      expect(getComputedStyle(wrapper).paddingInlineStart).to.equal('9px');
    } finally {
      probe.remove();
    }
  });

  it('routes a revealed required error into the trigger name and sets no inert aria-invalid', async () => {
    const filters = [
      { ...(teamFilters[0] as object), required: true },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar
        .filters=${filters}
        .strings=${{ fieldRequired: 'Pick at least one team.' }}
      ></lr-filter-bar>`
    );
    el.reportValidity();
    await el.updateComplete;
    const button = await trigger(el);
    const runs = [...button.children]
      .filter((child) => child.getAttribute('slot') === null)
      .map((child) => child.textContent!.trim());
    expect(runs, 'the error joins the trigger name as its own run').to.deep.equal([
      'Teams',
      'Pick at least one team.',
    ]);
    // Deliberate omission, documented on the class: lr-button forwards aria-label/haspopup/
    // expanded/pressed/current/describedby onto the element that owns the button role, and NOT
    // aria-invalid -- so writing one here would sit on a role-less host and reach nothing.
    expect(button.hasAttribute('aria-invalid')).to.equal(false);
  });
});

it('closes an open checkbox-menu across a disconnect and reconnect', async () => {
  const filters: LyraFilterBarFilterDefinition[] = [
    {
      filterId: 'teams',
      label: 'Teams',
      type: 'checkbox-menu',
      options: [{ value: 'core', label: 'Core' }],
    },
  ];
  const el = await fixture<LyraFilterBar>(
    html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`
  );
  const menu = control(el, 'teams') as HTMLElement & {
    open: boolean;
    updateComplete: Promise<unknown>;
  };
  (menu.querySelector('lr-button') as HTMLElement).click();
  await el.updateComplete;
  await menu.updateComplete;
  expect(menu.open, 'the menu opened').to.equal(true);

  // lr-popover suspends rather than closes on disconnect, so this bar closes the composed menu
  // itself -- a reparented filter bar must not come back with a menu the user never reopened.
  const parent = el.parentElement!;
  el.remove();
  await nextFrame();
  parent.append(el);
  await el.updateComplete;
  await waitUntil(
    () => (control(el, 'teams') as HTMLElement & { open: boolean }).open === false,
    'the composed checkbox menu reopens closed'
  );
});

describe("'checkbox-menu' trigger parity (caret, start-aligned content, part forwarding)", () => {
  const teamsFilters = (): LyraFilterBarFilterDefinition[] => [
    {
      filterId: 'teams',
      label: 'Teams',
      type: 'checkbox-menu',
      options: [
        { value: 'core', label: 'Core' },
        { value: 'design', label: 'Design' },
      ],
    },
  ];

  it('renders a with-caret disclosure chevron on the trigger, matching a select field', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${teamsFilters()}></lr-filter-bar>`
    );
    const trigger = control(el, 'teams').querySelector('lr-button') as HTMLElement & {
      withCaret: boolean;
      shadowRoot: ShadowRoot;
    };
    expect(trigger.withCaret, 'with-caret is set unconditionally on the trigger').to.equal(true);
    expect(
      trigger.shadowRoot.querySelector('[part="caret"]') !== null,
      'the disclosure chevron renders'
    ).to.equal(true);
  });

  it('start-aligns the trigger label/summary instead of centring them once the field stretches', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      style="inline-size: 480px"
      .filters=${teamsFilters()}
    ></lr-filter-bar>`);
    const trigger = control(el, 'teams').querySelector('lr-button') as HTMLElement & {
      shadowRoot: ShadowRoot;
      updateComplete: Promise<unknown>;
    };
    await trigger.updateComplete;
    const base = trigger.shadowRoot.querySelector('[part~="base"]') as HTMLElement;
    const labelSpan = trigger.querySelector('[part="filter-control-label"]') as HTMLElement;
    const baseRect = base.getBoundingClientRect();
    const labelRect = labelSpan.getBoundingClientRect();
    // A centred icon+label group in a 480px-wide trigger would sit far from the trigger's own
    // leading (padding) edge; start-aligned content sits right after it instead.
    expect(
      labelRect.left - baseRect.left,
      "the label starts near the trigger's own leading edge, not the middle of a 480px-wide trigger"
    ).to.be.lessThan(40);
  });

  it('forwards the trigger label wrapper and caret through filter-control-label-group/filter-control-expand-icon', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-filter-bar::part(filter-control-label-group) {
            background-color: rgb(1, 2, 3);
          }
          lr-filter-bar::part(filter-control-expand-icon) {
            color: rgb(4, 5, 6);
          }
        </style>
        <lr-filter-bar .filters=${teamsFilters()}></lr-filter-bar>
      </div>
    `);
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;
    const trigger = control(el, 'teams').querySelector('lr-button') as HTMLElement & {
      shadowRoot: ShadowRoot;
    };

    const labelWrapper = trigger.shadowRoot.querySelector('[part~="label"]') as HTMLElement;
    expect(
      getComputedStyle(labelWrapper).backgroundColor,
      'label alias reaches the rendered wrapper'
    ).to.equal('rgb(1, 2, 3)');

    const caret = trigger.shadowRoot.querySelector('[part="caret"]') as HTMLElement;
    expect(
      getComputedStyle(caret).color,
      'caret alias reaches the rendered chevron'
    ).to.equal('rgb(4, 5, 6)');
  });

  it('leaves every other filter type unaffected (unset-regression): no caret, no filter-control-label-group', async () => {
    const el = await fixture<LyraFilterBar>(
      html`<lr-filter-bar .filters=${basicFilters}></lr-filter-bar>`
    );
    const select = control(el, 'status') as HTMLElement & { shadowRoot: ShadowRoot };
    expect(
      select.shadowRoot.querySelector('[part="caret"]') !== null,
      "a select field has its own expand-icon, never lr-button's caret"
    ).to.equal(false);
  });
});

describe('combobox tag remove-button part forwarding', () => {
  it('forwards tag__remove-button/tag__remove-button__base through filter-control-* aliases, reaching the rendered button', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        multiple: true,
        options: [{ value: 'urgent', label: 'Urgent' }],
      },
    ];
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-filter-bar::part(filter-control-tag-remove-button) {
            background-color: rgb(7, 8, 9);
          }
          lr-filter-bar::part(filter-control-tag-remove-button-base) {
            color: rgb(10, 11, 12);
          }
        </style>
        <lr-filter-bar .filters=${filters} .value=${{ tags: ['urgent'] }}></lr-filter-bar>
      </div>
    `);
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;

    const combobox = control(el, 'tags') as HTMLElement & { updateComplete: Promise<unknown> };
    await combobox.updateComplete;

    const removeButton = combobox.shadowRoot!.querySelector<HTMLElement>(
      '[part~="tag__remove-button"]'
    );
    expect(removeButton !== null, "the tag's remove button renders").to.equal(true);
    expect(
      getComputedStyle(removeButton!).backgroundColor,
      'tag__remove-button alias reaches the rendered remove button'
    ).to.equal('rgb(7, 8, 9)');

    const removeButtonBase = combobox.shadowRoot!.querySelector<HTMLElement>(
      '[part~="tag__remove-button__base"]'
    );
    expect(removeButtonBase !== null, "the remove button's icon wrapper renders").to.equal(true);
    expect(
      getComputedStyle(removeButtonBase!).color,
      'tag__remove-button__base alias reaches the rendered icon wrapper'
    ).to.equal('rgb(10, 11, 12)');
  });

  it('is unaffected for a single-value combobox with no selected tags (unset-regression)', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[
        {
          filterId: 'owner',
          label: 'Owner',
          type: 'combobox',
          options: [{ value: 'ada', label: 'Ada' }],
        },
      ] as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);
    const combobox = control(el, 'owner') as HTMLElement & { shadowRoot: ShadowRoot };
    expect(
      combobox.shadowRoot.querySelector('[part~="tag__remove-button"]') !== null,
      'no tag, so no remove button, exactly as before this forwarding existed'
    ).to.equal(false);
  });
});

describe("'chip' (control-less) filters", () => {
  /** A mixed schema: one ordinary control filter plus one control-less chip filter. */
  const chipFilters: LyraFilterBarFilterDefinition[] = [
    { filterId: 'query', label: 'Query', type: 'text' },
    { filterId: 'day', label: 'Day', type: 'chip' },
  ];

  /** The D7 pairing: a domain sentinel `clearValue` is only coherent alongside its own `isEmpty`. */
  const sentinelChipFilters: LyraFilterBarFilterDefinition[] = [
    {
      filterId: 'day',
      label: 'Day',
      type: 'chip',
      clearValue: 'all',
      isEmpty: (value) => value === 'all',
    },
  ];

  const resetButton = (el: LyraFilterBar): HTMLElement & { disabled: boolean } =>
    el.shadowRoot!.querySelector('[part="reset-button"]') as HTMLElement & {
      disabled: boolean;
    };

  it('admits a chip definition that declares no options and no custom adapter', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${chipFilters}></lr-filter-bar>
    `);
    expect(el.filters.map((f) => f.filterId)).to.deep.equal(['query', 'day']);
  });

  it('round-trips a chip value through the controlled record and counts it as active', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${chipFilters}></lr-filter-bar>
    `);
    el.value = { day: '2026-09-17' };
    await el.updateComplete;
    expect(el.value).to.deep.equal({ day: '2026-09-17' });
    expect(el.hasActiveFilters).to.be.true;
  });

  it('enables the reset button when only a chip filter is set', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${chipFilters}></lr-filter-bar>
    `);
    expect(resetButton(el).disabled).to.be.true;
    el.value = { day: '2026-09-17' };
    await el.updateComplete;
    expect(resetButton(el).disabled).to.be.false;
  });

  it('applies the built-in emptiness rule when the definition declares no isEmpty', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${chipFilters}></lr-filter-bar>
    `);
    el.value = { day: '' };
    await el.updateComplete;
    expect('day' in el.value).to.be.false;
    expect(el.hasActiveFilters).to.be.false;
  });

  it("honors a declared isEmpty so a domain sentinel never counts as set", async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${sentinelChipFilters}></lr-filter-bar>
    `);
    el.value = { day: 'all' };
    await el.updateComplete;
    expect('day' in el.value).to.be.false;
    expect(el.hasActiveFilters).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="chip"]') === null).to.be.true;
  });

  it('resolves an absent chip key to its declared clearValue before the emptiness predicate', async () => {
    const seen: unknown[] = [];
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'day',
        label: 'Day',
        type: 'chip',
        clearValue: 'all',
        isEmpty: (value) => {
          seen.push(value);
          // Deliberately only understands the sentinel: an `undefined` leaking in here would be
          // reported as SET, which is exactly the D8 regression this guards.
          return value === 'all';
        },
      },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(el.hasActiveFilters).to.be.false;
    expect(seen.includes(undefined), 'never asked about an absent key as `undefined`').to.be.false;
    expect(seen.includes('all'), 'asked about the declared clearValue instead').to.be.true;
  });

  it('lets a required chip filter participate in validity bookkeeping', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip', required: true },
    ];
    const el = document.createElement('lr-filter-bar') as LyraFilterBar;
    el.filters = filters;
    const mountPromise = oneEvent(el, 'lr-validity-change');
    document.body.appendChild(el);
    const mountEvent = await mountPromise;
    expect(mountEvent.detail.valid).to.be.false;
    expect(mountEvent.detail.invalidFilterIds).to.deep.equal(['day']);
    expect(el.invalidFilterIds).to.deep.equal(['day']);
    expect(el.checkValidity()).to.be.false;

    const validPromise = oneEvent(el, 'lr-validity-change');
    el.value = { day: '2026-09-17' };
    const validEvent = await validPromise;
    expect(validEvent.detail.valid).to.be.true;
    expect(validEvent.detail.invalidFilterIds).to.deep.equal([]);
    el.remove();
  });

  it('restores a chip filter to its own defaultValue on reset(), emitting lr-input then lr-reset', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip', defaultValue: '2026-01-01' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    `);
    el.value = { day: '2026-09-17' };
    await el.updateComplete;

    const order: string[] = [];
    let inputDetail: LyraFilterBarInputDetail | undefined;
    el.addEventListener('lr-input', (e) => {
      order.push('lr-input');
      inputDetail = (e as CustomEvent<LyraFilterBarInputDetail>).detail;
    });
    el.addEventListener('lr-reset', () => order.push('lr-reset'));
    const resetPromise = oneEvent(el, 'lr-reset');
    el.reset();
    const resetEvent = await resetPromise;

    expect(order).to.deep.equal(['lr-input', 'lr-reset']);
    expect(inputDetail!.filterId).to.equal(undefined);
    expect(inputDetail!.value).to.deep.equal({ day: '2026-01-01' });
    expect(resetEvent.detail.value).to.deep.equal({ day: '2026-01-01' });
    expect(el.value).to.deep.equal({ day: '2026-01-01' });
  });

  it('renders no control of its own', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${chipFilters}></lr-filter-bar>
    `);
    expect(el.shadowRoot!.querySelector('[data-filter-id="day"]') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[data-filter-id="query"]') === null).to.be.false;
  });

  it('claims no toolbar cell, so no field wrapper (and no field-<filterId> token) is emitted for it', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'query', label: 'Query', type: 'text' },
      { filterId: 'day', label: 'Day', type: 'chip' },
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        options: [{ value: 'open', label: 'Open' }],
      },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    `);
    const fieldParts = [...el.shadowRoot!.querySelectorAll('[part~="field"]')].map((node) =>
      node.getAttribute('part'),
    );
    expect(fieldParts).to.deep.equal(['field field-query', 'field field-status']);
  });

  it('keeps an unrecognized filter type on the lr-select fallback (never "not a known type")', async () => {
    const filters = [
      { filterId: 'day', label: 'Day', type: 'chip' },
      { filterId: 'weird', label: 'Weird', type: 'not-a-real-type' },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    `);
    expect(el.shadowRoot!.querySelector('[data-filter-id="day"]') === null).to.be.true;
    expect(control(el, 'weird').localName).to.equal('lr-select');
  });

  it('renders an all-chip toolbar with no empty field column, keeping the reset action', async () => {
    const allChipFilters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
      { filterId: 'region', label: 'Region', type: 'chip' },
    ];
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 640px">
        <lr-filter-bar id="all-chip" .filters=${allChipFilters}></lr-filter-bar>
        <lr-filter-bar id="no-filters" .filters=${[]}></lr-filter-bar>
      </div>
    `);
    const allChip = wrapper.querySelector('#all-chip') as LyraFilterBar;
    const noFilters = wrapper.querySelector('#no-filters') as LyraFilterBar;
    await Promise.all([allChip.updateComplete, noFilters.updateComplete]);
    const rows = await Promise.all(
      [allChip, noFilters].map(async (bar) => {
        const button = bar.shadowRoot!.querySelector('[part="reset-button"]') as HTMLElement & {
          updateComplete: Promise<unknown>;
        };
        await button.updateComplete;
        return bar.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
      }),
    );

    expect(allChip.shadowRoot!.querySelectorAll('[part~="field"]').length).to.equal(0);
    expect(
      allChip.shadowRoot!.querySelector('[part="reset-button"]') === null,
      'the reset action is an all-chip bar’s "clear all"',
    ).to.be.false;
    expect(
      (allChip.shadowRoot!.querySelector('[part="end"]') as HTMLElement).hasAttribute('hidden'),
    ).to.be.true;
    expect(rows[0]!.getBoundingClientRect().height).to.be.closeTo(
      rows[1]!.getBoundingClientRect().height,
      1,
    );
  });

  it('never enters the text-sync path, so an all-chip bar renders no lr-input at all', async () => {
    const allChipFilters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${allChipFilters}></lr-filter-bar>
    `);
    el.value = { day: '2026-09-17' };
    await el.updateComplete;
    el.value = {};
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-input[data-filter-id]') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[data-filter-id]') === null).to.be.true;
  });

  const chipTexts = (el: LyraFilterBar): string[] =>
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="chip"]')].map((chip) =>
      chip.textContent!.trim(),
    );

  it('renders "<label>: <formatValue(value, effectiveLocale)>" in the active-filter row', async () => {
    const calls: readonly unknown[][] = [];
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'day',
        label: 'Day',
        type: 'chip',
        formatValue: (value, locale) => {
          (calls as unknown[][]).push([value, locale]);
          return new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            timeZone: 'UTC',
          }).format(new Date(`${String(value)}T00:00:00Z`));
        },
      },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;

    const expected = new Intl.DateTimeFormat(effectiveLocaleOf(el), {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(new Date('2026-09-17T00:00:00Z'));
    expect(chipTexts(el)).to.deep.equal([`Day: ${expected}`]);
    expect(calls.length).to.be.greaterThan(0);
    expect(calls[0]![0]).to.equal('2026-09-17');
    expect(calls[0]![1]).to.equal(effectiveLocaleOf(el));
  });

  it('re-invokes formatValue with the new effectiveLocale when the inherited language changes', async () => {
    const seen: string[] = [];
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'day',
        label: 'Day',
        type: 'chip',
        formatValue: (value, locale) => {
          seen.push(locale);
          return `${String(value)}@${locale}`;
        },
      },
    ];
    const wrapper = await fixture<HTMLElement>(html`
      <div lang="fr">
        <lr-filter-bar .filters=${filters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
      </div>
    `);
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await el.updateComplete;
    expect(effectiveLocaleOf(el)).to.equal('fr');
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17@fr']);

    wrapper.setAttribute('lang', 'de');
    el.requestUpdate();
    await el.updateComplete;
    expect(effectiveLocaleOf(el)).to.equal('de');
    expect(seen[seen.length - 1]).to.equal('de');
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17@de']);
  });

  it('falls back to String(value) verbatim with no formatValue, never through the date tail', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
      { filterId: 'route', label: 'Route', type: 'chip' },
      { filterId: 'span', label: 'Span', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${filters}
        .value=${{
          day: '2026-09-17',
          route: 'a/b',
          span: '2026-01-01/2026-01-31',
        }}
      ></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(chipTexts(el)).to.deep.equal([
      'Day: 2026-09-17',
      'Route: a/b',
      'Span: 2026-01-01/2026-01-31',
    ]);
  });

  it('formats an array value as a localized conjunction list with no formatValue', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'regions', label: 'Regions', type: 'chip', clearValue: [] },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ regions: ['North', 'South'] }}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(chipTexts(el)).to.deep.equal([
      `Regions: ${new Intl.ListFormat(effectiveLocaleOf(el), {
        style: 'long',
        type: 'conjunction',
      }).format(['North', 'South'])}`,
    ]);
  });

  it('falls back instead of throwing for a non-callable formatValue from an untyped boundary', async () => {
    const filters = [
      { filterId: 'day', label: 'Day', type: 'chip', formatValue: 'not-a-function' },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17']);
  });

  it('honors activeFiltersDisplay for a chip filter exactly like every other type', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip', defaultValue: '2026-01-01' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ day: '2026-01-01' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(chipTexts(el), "'all' is the default and shows a filter sitting at its default").to.deep.equal([
      'Day: 2026-01-01',
    ]);

    el.activeFiltersDisplay = 'changed';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="active-filters"]') === null).to.be.true;

    el.value = { day: '2026-09-17' };
    await el.updateComplete;
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17']);

    el.activeFiltersDisplay = 'hidden';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="active-filters"]') === null).to.be.true;
    expect(el.hasActiveFilters, 'hidden only hides the row, it never unsets the filter').to.be.true;
  });

  const removeChip = async (el: LyraFilterBar, filterId: string): Promise<void> => {
    const chip = el.shadowRoot!.querySelector(
      `[part="chip"][value="${filterId}"]`,
    ) as HTMLElement & { updateComplete: Promise<unknown> };
    await chip.updateComplete;
    (chip.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
  };

  it('clears a chip filter from its own chip removal, emitting exactly one lr-input', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${chipFilters}
        .value=${{ query: 'errors', day: '2026-09-17' }}
      ></lr-filter-bar>
    `);
    await el.updateComplete;
    let inputCount = 0;
    el.addEventListener('lr-input', () => (inputCount += 1));
    const inputPromise = oneEvent(el, 'lr-input');
    await removeChip(el, 'day');
    const event = await inputPromise;

    expect(inputCount).to.equal(1);
    expect(event.detail.filterId).to.equal('day');
    expect(event.detail.appliedPreset).to.equal(undefined);
    expect(event.detail.value).to.deep.equal({ query: 'errors' });
    expect(el.value).to.deep.equal({ query: 'errors' });
  });

  it("writes '' on removal when the definition declares no clearValue", async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${chipFilters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    await removeChip(el, 'day');
    expect('day' in el.value).to.be.false;
    expect(el.hasActiveFilters).to.be.false;
  });

  it('writes a declared array clearValue on removal for an array-valued chip filter', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'regions',
        label: 'Regions',
        type: 'chip',
        clearValue: [],
        // Only an empty array counts as cleared here, so a `''` written instead would stay SET.
        isEmpty: (value) => Array.isArray(value) && value.length === 0,
      },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ regions: ['North'] }}></lr-filter-bar>
    `);
    await el.updateComplete;
    await removeChip(el, 'regions');
    expect('regions' in el.value).to.be.false;
    expect(el.hasActiveFilters).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="chip"]') === null).to.be.true;
  });

  it('writes a declared sentinel clearValue on removal when paired with isEmpty', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${sentinelChipFilters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17']);
    await removeChip(el, 'day');
    expect('day' in el.value).to.be.false;
    expect(el.hasActiveFilters).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="active-filters"]') === null).to.be.true;
  });

  it('is cleared by reset() alongside every other filter', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${chipFilters}
        .value=${{ query: 'errors', day: '2026-09-17' }}
      ></lr-filter-bar>
    `);
    await el.updateComplete;
    const resetPromise = oneEvent(el, 'lr-reset');
    el.reset();
    const resetEvent = await resetPromise;
    expect(resetEvent.detail.value).to.deep.equal({});
    expect(el.value).to.deep.equal({});
    expect(el.hasActiveFilters).to.be.false;
  });

  it('renders a non-removable chip while disabled, and reset() stays a no-op', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar disabled .filters=${chipFilters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement;
    expect(chip.hasAttribute('removable')).to.be.false;

    let fired = false;
    el.addEventListener('lr-reset', () => (fired = true));
    el.reset();
    expect(fired).to.be.false;
    expect(el.value).to.deep.equal({ day: '2026-09-17' });
  });

  it('keeps focus in an all-chip bar, where there is no control to fall back to', async () => {
    const deepActive = (): Element | null => {
      let node: Element | null = document.activeElement;
      while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
      return node;
    };
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="chip"]') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await chip.updateComplete;
    chip.focus();
    const remove = chip.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    expect(chip.shadowRoot!.activeElement === remove).to.be.true;

    remove.click();
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="chip"]') === null);

    expect('day' in el.value).to.be.false;
    expect(el.shadowRoot!.querySelector('[data-filter-id]') === null).to.be.true;
    await waitUntil(() => deepActive()?.getAttribute('part') === 'base', 'focus returns to the filter group');
  });

  it('leaves a schema declaring no chip filter byte-identical (unset regression)', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        options: [{ value: 'open', label: 'Open' }],
      },
      {
        filterId: 'tags',
        label: 'Tags',
        type: 'combobox',
        multiple: true,
        options: [{ value: 'urgent', label: 'Urgent' }],
      },
      {
        filterId: 'kinds',
        label: 'Kinds',
        type: 'checkbox-menu',
        options: [{ value: 'bug', label: 'Bug' }],
      },
      { filterId: 'query', label: 'Query', type: 'text' },
      { filterId: 'created', label: 'Created', type: 'date' },
      { filterId: 'range', label: 'Active period', type: 'date-range' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    `);
    await el.updateComplete;

    const fieldParts = [...el.shadowRoot!.querySelectorAll('[part~="field"]')].map((node) =>
      node.getAttribute('part'),
    );
    expect(fieldParts).to.deep.equal([
      'field field-status',
      'field field-tags',
      'field field-kinds',
      'field field-query',
      'field field-created',
      'field field-range',
    ]);
    expect(
      [...el.shadowRoot!.querySelectorAll('[data-filter-id]')].map((node) => [
        node.getAttribute('data-filter-id'),
        node.localName,
      ]),
    ).to.deep.equal([
      ['status', 'lr-select'],
      ['tags', 'lr-combobox'],
      ['kinds', 'lr-dropdown'],
      ['query', 'lr-input'],
      ['created', 'lr-date-input'],
      ['range', 'lr-date-input'],
    ]);
  });

  it('is accessible as an all-chip bar with active chips', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
      { filterId: 'region', label: 'Region', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${filters}
        .value=${{ day: '2026-09-17', region: 'North' }}
      ></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]').length).to.equal(2);
    await expect(el).to.be.accessible();
  });

  it('is accessible as a mixed control/chip bar with active chips and a revealed required error', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      {
        filterId: 'status',
        label: 'Status',
        type: 'select',
        options: [{ value: 'open', label: 'Open' }],
        required: true,
      },
      { filterId: 'query', label: 'Query', type: 'text' },
      { filterId: 'day', label: 'Day', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${filters}
        .value=${{ query: 'errors', day: '2026-09-17' }}
      ></lr-filter-bar>
    `);
    el.reportValidity();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]').length).to.equal(2);
    await expect(el).to.be.accessible();
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`contains an unbroken chip value inside a 320px ${direction.toUpperCase()} all-chip allocation`, async () => {
      const longValue = 'ValeurDeFiltreLocaliseeSansPointDeCoupure'.repeat(100);
      const filters: LyraFilterBarFilterDefinition[] = [
        { filterId: 'day', label: 'Day', type: 'chip' },
      ];
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
          <lr-filter-bar
            style="inline-size: 100%;"
            .filters=${filters}
            .value=${{ day: longValue }}
          ></lr-filter-bar>
        </div>
      `);
      const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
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

  it('drops a duplicate chip filterId, keeping the first declaration', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
      { filterId: 'day', label: 'Second day', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(el.filters.map((f) => f.label)).to.deep.equal(['Day']);
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17']);
  });

  it('drops a chip filter value once its definition leaves the schema', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${chipFilters}
        .value=${{ query: 'errors', day: '2026-09-17' }}
      ></lr-filter-bar>
    `);
    await el.updateComplete;
    expect(el.value).to.deep.equal({ query: 'errors', day: '2026-09-17' });

    el.filters = [{ filterId: 'query', label: 'Query', type: 'text' }];
    await el.updateComplete;
    expect(el.value).to.deep.equal({ query: 'errors' });
    expect(chipTexts(el)).to.deep.equal(['Query: errors']);
  });

  it('survives a disconnect/reconnect cycle as an all-chip bar', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'day', label: 'Day', type: 'chip' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters} .value=${{ day: '2026-09-17' }}></lr-filter-bar>
    `);
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;

    expect(el.value).to.deep.equal({ day: '2026-09-17' });
    expect(chipTexts(el)).to.deep.equal(['Day: 2026-09-17']);
    expect(el.shadowRoot!.querySelectorAll('[part~="field"]').length).to.equal(0);
    await removeChip(el, 'day');
    expect('day' in el.value).to.be.false;
  });

  it('falls back to the built-in emptiness rule for a non-callable isEmpty from an untyped boundary', async () => {
    const filters = [
      { filterId: 'day', label: 'Day', type: 'chip', isEmpty: 'not-a-function' },
    ] as unknown as LyraFilterBarFilterDefinition[];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar .filters=${filters}></lr-filter-bar>
    `);
    el.value = { day: '2026-09-17' };
    await el.updateComplete;
    expect(el.value).to.deep.equal({ day: '2026-09-17' });
    expect(el.hasActiveFilters).to.be.true;

    el.value = { day: '' };
    await el.updateComplete;
    expect('day' in el.value).to.be.false;
  });
});
