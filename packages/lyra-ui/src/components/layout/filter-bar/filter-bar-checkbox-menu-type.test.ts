import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-checkbox.js';
import '../../lr-time-range.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition, LyraFilterBarInputDetail } from '../../lr-filter-bar.js';
import { basicFilters, control } from '../../../../test/filter-bar-fixtures.js';

expectLocaleFallback('de', ['chooseDate', 'datePickerTitleDescription', 'filterBarActiveFilters', 'filterBarReset', 'nextMonth', 'noMatches', 'openCalendar', 'previousMonth', 'removeWithContext', 'selectValueMissing']);

expectLocaleFallback('fr', ['filterBarActiveFilters', 'filterBarReset', 'removeWithContext']);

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
