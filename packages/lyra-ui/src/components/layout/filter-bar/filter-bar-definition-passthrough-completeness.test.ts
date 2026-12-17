import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-checkbox.js';
import '../../lr-time-range.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition, LyraFilterBarInputDetail } from '../../lr-filter-bar.js';
import { basicFilters, control } from '../../../../test/filter-bar-fixtures.js';

expectLocaleFallback('de', ['chooseDate', 'datePickerTitleDescription', 'filterBarActiveFilters', 'filterBarReset', 'nextMonth', 'noMatches', 'openCalendar', 'previousMonth', 'removeWithContext', 'selectValueMissing']);

expectLocaleFallback('fr', ['filterBarActiveFilters', 'filterBarReset', 'removeWithContext']);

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
