import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-checkbox.js';
import '../../lr-time-range.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition } from '../../lr-filter-bar.js';
import { basicFilters, control, nativeInput } from '../../../../test/filter-bar-fixtures.js';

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
