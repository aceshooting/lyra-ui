import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select.class.js';
import '../../lr-tree-select.js';

const SAMPLE_NODES: readonly LyraTreeSelectNode[] = [
  {
    id: 'eng',
    label: 'Engineering',
    description: 'Core engineering org',
    children: [
      {
        id: 'eng-fe',
        label: 'Frontend',
        children: [
          { id: 'eng-fe-ds', label: 'Design Systems', value: 'ds' },
          { id: 'eng-fe-web', label: 'Web Platform' },
        ],
      },
      { id: 'eng-be', label: 'Backend' },
      { id: 'eng-sec', label: 'Security', disabled: true },
    ],
  },
  {
    id: 'ops',
    label: 'Operations',
    selectable: false,
    children: [
      { id: 'ops-it', label: 'IT Support' },
      { id: 'ops-fin', label: 'Finance' },
    ],
  },
];

describe('<lr-tree-select>', () => {
  it('leaves focus and lifecycle events alone when it first renders closed', async () => {
    const host = await fixture<HTMLElement>(html`<div><input /></div>`);
    const input = host.querySelector('input')!;
    input.focus();
    let hidden = 0;
    host.addEventListener('lr-after-hide', () => (hidden += 1));
    const el = document.createElement('lr-tree-select') as LyraTreeSelect;
    host.append(el);
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement?.localName).to.equal('input');
    expect(hidden).to.equal(0);
  });

  it('renders accessible closed and open states with ARIA combobox and tree semantics', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        label="Department"
        hint="Pick an org unit"
        placeholder="Select department"
        .nodes=${SAMPLE_NODES}
      ></lr-tree-select>
    `);

    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    const tree = el.shadowRoot!.querySelector<HTMLElement>('[part="tree"]')!;

    expect(trigger.getAttribute('role')).to.equal('combobox');
    expect(trigger.getAttribute('aria-haspopup')).to.equal('tree');
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    expect(trigger.getAttribute('aria-controls')).to.equal(tree.id);
    expect(tree.getAttribute('role')).to.equal('tree');
    expect(tree.getAttribute('aria-multiselectable')).to.equal('false');
    await expect(el).to.be.accessible();

    await el.show();
    await el.updateComplete;
    expect(trigger.getAttribute('aria-expanded')).to.equal('true');
    const items = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]');
    expect(items.length).to.equal(2);
    expect(items[0]?.getAttribute('aria-level')).to.equal('1');
    expect(items[0]?.getAttribute('aria-setsize')).to.equal('2');
    expect(items[0]?.getAttribute('aria-posinset')).to.equal('1');
    expect(items[0]?.getAttribute('aria-expanded')).to.equal('false');
    await expect(el).to.be.accessible();

    await el.hide();
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('remains accessible in multiple, searchable, empty, and custom-slot states', async () => {
    const multi = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        aria-label="Scopes"
        multiple
        searchable
        clearable
        .nodes=${SAMPLE_NODES}
        .values=${['ds', 'eng-be', 'ops-it', 'ops-fin']}
      >
        <span slot="start">S</span>
        <span slot="end">E</span>
        <span slot="hint">Custom hint</span>
        <span slot="error">Custom error</span>
      </lr-tree-select>
    `);

    await multi.show();
    await multi.updateComplete;

    const tags = multi.shadowRoot!.querySelectorAll('[part~="tag"]');
    expect(tags.length).to.equal(4); // 3 visible + 1 overflow
    const overflow = multi.shadowRoot!.querySelector('[part~="tag-overflow"]')!;
    expect(overflow.textContent?.trim()).to.equal('+1 more');
    const clearBtn = multi.shadowRoot!.querySelector('[part="clear-button"]');
    expect(clearBtn !== null).to.equal(true);
    await expect(multi).to.be.accessible();

    // Empty tree open state stays accessible with no aria-required-children error
    const empty = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Empty tree" searchable></lr-tree-select>
    `);
    await empty.show();
    await empty.updateComplete;
    expect(empty.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No data');
    await expect(empty).to.be.accessible();
  });

  it('participates in FormData for single and multiple modes and updates synchronously on name change', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-tree-select name="dept" value="eng-be" .nodes=${SAMPLE_NODES}></lr-tree-select>
      </form>
    `);
    const el = form.querySelector<LyraTreeSelect>('lr-tree-select')!;
    expect(el.value).to.equal('eng-be');
    expect(el.values).to.deep.equal(['eng-be']);
    expect(new FormData(form).getAll('dept')).to.deep.equal(['eng-be']);

    el.name = 'team';
    expect(new FormData(form).getAll('team')).to.deep.equal(['eng-be']);

    el.multiple = true;
    el.values = ['ds', 'ops-it'];
    expect(el.value).to.deep.equal(['ds', 'ops-it']);
    expect(new FormData(form).getAll('team')).to.deep.equal(['ds', 'ops-it']);

    el.name = '';
    expect([...new FormData(form).entries()].length).to.equal(0);

    el.name = 'scopes';
    expect(new FormData(form).getAll('scopes')).to.deep.equal(['ds', 'ops-it']);

    // Switching back to single collapses values to first entry
    el.multiple = false;
    expect(el.values).to.deep.equal(['ds']);
    expect(el.value).to.equal('ds');
    expect(new FormData(form).getAll('scopes')).to.deep.equal(['ds']);

    // Assigning multi-element values in single mode after mount clamps to first item
    el.values = ['eng-be', 'ops-it'];
    expect(el.values).to.deep.equal(['eng-be']);
    expect(el.value).to.equal('eng-be');

    // Initial multi-element values in single mode clamps on first update
    const preClamp = await fixture<LyraTreeSelect>(html`
      <lr-tree-select name="single" .values=${['ds', 'eng-be']} .nodes=${SAMPLE_NODES}></lr-tree-select>
    `);
    expect(preClamp.values).to.deep.equal(['ds']);
    expect(preClamp.value).to.equal('ds');
  });

  it('handles required validation, customValidity preservation across formResetCallback, and state restore', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-tree-select
          name="dept"
          label="Department"
          required
          value="eng-be"
          .nodes=${SAMPLE_NODES}
        ></lr-tree-select>
      </form>
    `);
    const el = form.querySelector<LyraTreeSelect>('lr-tree-select')!;
    expect(el.checkValidity()).to.equal(true);
    expect(el.matches(':state(valid)')).to.equal(true);
    expect(el.matches(':state(required)')).to.equal(true);

    el.value = '';
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.equal('Please select an option.');
    expect(el.matches(':state(blank)')).to.equal(true);

    let invalidFired = false;
    el.addEventListener('lr-invalid', (e) => {
      invalidFired = true;
      e.preventDefault();
    });
    expect(el.reportValidity()).to.equal(false);
    expect(invalidFired).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(true);

    // Custom validity survives formResetCallback while default value and interaction flag reset
    el.setCustomValidity('Server rejected selection');
    expect(el.validationMessage).to.equal('Server rejected selection');
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('eng-be');
    expect(el.values).to.deep.equal(['eng-be']);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Server rejected selection');

    el.resetValidity();
    expect(el.checkValidity()).to.equal(true);

    // Multi-select defaultValues reset + formStateRestoreCallback (FormData, JSON string, invalid)
    el.multiple = true;
    el.defaultValues = ['ds', 'ops-fin'];
    el.values = ['eng-be'];
    form.reset();
    expect(el.values).to.deep.equal(['ds', 'ops-fin']);

    const fdState = new FormData();
    fdState.append('dept', 'ops-it');
    fdState.append('dept', 'ops-fin');
    el.formStateRestoreCallback(fdState, 'restore');
    expect(el.values).to.deep.equal(['ops-it', 'ops-fin']);

    el.formStateRestoreCallback(JSON.stringify(['ds']), 'restore');
    expect(el.values).to.deep.equal(['ds']);

    el.formStateRestoreCallback('{invalid-json', 'restore');
    expect(el.values).to.deep.equal([]);

    el.formStateRestoreCallback(null, 'restore');
    expect(el.values).to.deep.equal([]);

    el.multiple = false;
    el.formStateRestoreCallback('eng-be', 'autocomplete');
    expect(el.value).to.equal('eng-be');
    el.formStateRestoreCallback(null, 'restore');
    expect(el.value).to.equal('');
  });

  it('enforces disabled, same-task <fieldset disabled>, and readonly contracts', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset>
          <lr-tree-select
            name="dept"
            label="Dept"
            required
            clearable
            value="eng-be"
            .nodes=${SAMPLE_NODES}
          ></lr-tree-select>
        </fieldset>
      </form>
    `);
    const fieldset = form.querySelector('fieldset')!;
    const el = form.querySelector<LyraTreeSelect>('lr-tree-select')!;

    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);

    // Same-task <fieldset disabled> guard BEFORE formDisabledCallback runs
    fieldset.disabled = true;
    expect(el.matches(':disabled')).to.equal(true);
    el.open = true;
    expect(el.open).to.equal(false);
    el.click();
    expect(el.open).to.equal(false);

    await waitUntil(() => el.effectiveDisabled);
    expect(el.open).to.equal(false);
    expect(el.matches(':state(disabled)')).to.equal(true);

    fieldset.disabled = false;
    await waitUntil(() => !el.effectiveDisabled);

    // Direct disabled property closes popup and clears stale open attribute
    await el.show();
    el.disabled = true;
    expect(el.open).to.equal(false);
    el.setAttribute('open', '');
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    el.disabled = false;

    // Readonly stays focusable, bars validation, blocks opening, hides clear button
    el.readonly = true;
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    expect(trigger.getAttribute('aria-readonly')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.equal(true);
    el.open = true;
    expect(el.open).to.equal(false);
    el.value = '';
    expect(el.checkValidity()).to.equal(true);
    el.readonly = false;
  });

  it('supports both clearable and with-clear aliases and announces clear', async () => {
    for (const attr of ['clearable', 'with-clear'] as const) {
      const el = await fixture<LyraTreeSelect>(
        attr === 'clearable'
          ? html`<lr-tree-select label="Dept" clearable value="eng-be" .nodes=${SAMPLE_NODES}></lr-tree-select>`
          : html`<lr-tree-select label="Dept" with-clear value="eng-be" .nodes=${SAMPLE_NODES}></lr-tree-select>`,
      );
      const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      expect(clearBtn !== null).to.equal(true);
      expect([el.withClear, el.clearable, el.hasAttribute('with-clear')]).to.deep.equal([true, true, true]);

      const clearEventPromise = oneEvent(el, 'lr-clear');
      const changeEventPromise = oneEvent(el, 'lr-change');
      clearBtn.click();
      await clearEventPromise;
      const changeEvent = (await changeEventPromise) as CustomEvent;
      expect(changeEvent.detail).to.deep.equal({ value: '', values: [] });
      expect(el.value).to.equal('');
      expect(sinkTexts('polite').some((t) => t.includes('Selection cleared'))).to.equal(true);
    }

    const synced = await fixture<LyraTreeSelect>(
      html`<lr-tree-select label="Dept" value="eng-be" .nodes=${SAMPLE_NODES}></lr-tree-select>`,
    );
    synced.clearable = true;
    await synced.updateComplete;
    expect([synced.withClear, synced.clearable, synced.hasAttribute('with-clear'), synced.hasAttribute('clearable')]).to.deep.equal([
      true, true, true, false,
    ]);
    synced.withClear = false;
    await synced.updateComplete;
    expect([synced.withClear, synced.clearable, synced.hasAttribute('with-clear'), synced.hasAttribute('clearable')]).to.deep.equal([
      false, false, false, false,
    ]);
  });

  it('normalizes closed-set reflected attributes, blank max-tag-count, and attribute removal', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        label="Dept"
        multiple
        cascade="invalid-cascade"
        size="giant"
        appearance="shiny"
        label-display="ghost"
        label-placement="bottom"
        max-tag-count=""
        .nodes=${SAMPLE_NODES}
        .values=${['ds', 'eng-be', 'ops-it', 'ops-fin']}
      ></lr-tree-select>
    `);

    expect(el.cascade).to.equal('none');
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.maxTagCount).to.equal(3);

    // Direct invalid property writes repair reflected attributes
    el.cascade = 'down';
    await el.updateComplete;
    expect(el.getAttribute('cascade')).to.equal('down');
    (el as unknown as { cascade: string }).cascade = 'bogus';
    expect(el.cascade).to.equal('none');
    expect(el.getAttribute('cascade')).to.equal('none');

    // Removing attributes restores defaults
    el.setAttribute('size', 'l');
    await el.updateComplete;
    expect(el.size).to.equal('l');
    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.size).to.equal('m');

    // Valid labelDisplay and labelPlacement values reflect properly
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    await el.updateComplete;
    expect(el.getAttribute('label-display')).to.equal('hidden');
    expect(el.getAttribute('label-placement')).to.equal('start');
    el.labelDisplay = 'visible';
    el.labelPlacement = 'top';

    // maxTagCount = 0 shows all tags without overflow chip
    el.maxTagCount = 0;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="tag"]').length).to.equal(4);
    expect(el.shadowRoot!.querySelector('[part~="tag-overflow"]') === null).to.equal(true);

    // Test all appearances and pill + sizes render cleanly
    for (const appearance of ['outlined', 'filled', 'filled-outlined', 'plain', 'accent'] as const) {
      el.appearance = appearance;
      await el.updateComplete;
      expect(el.getAttribute('appearance')).to.equal(appearance);
    }
    el.pill = true;
    await el.updateComplete;
    expect(el.hasAttribute('pill')).to.equal(true);
  });

  it('forwards focus, blur, and click to the trigger and relays focus/blur events', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select label="Dept" .nodes=${SAMPLE_NODES}></lr-tree-select>
    `);
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;

    const focusPromise = oneEvent(el, 'focus');
    await focusByKeyboard(el);
    await focusPromise;
    expect(el.shadowRoot!.activeElement === trigger).to.equal(true);

    const blurPromise = oneEvent(el, 'blur');
    el.blur();
    await blurPromise;
    expect(el.shadowRoot!.activeElement === null).to.equal(true);

    const showPromise = oneEvent(el, 'lr-show');
    el.click();
    await showPromise;
    expect(el.open).to.equal(true);
    await el.hide();
  });

  it('localizes default English strings and applies .strings overrides to the DOM', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        searchable
        clearable
        multiple
        .nodes=${SAMPLE_NODES}
        .values=${['ds', 'eng-be', 'ops-it', 'ops-fin']}
      ></lr-tree-select>
    `);
    await el.show();
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="clear-button"]')?.getAttribute('aria-label')).to.equal('Clear');
    expect(el.shadowRoot!.querySelector('[part="search-input"]')?.getAttribute('placeholder')).to.equal('Search…');
    expect(el.shadowRoot!.querySelector('[part~="tag-overflow"]')?.textContent?.trim()).to.equal('+1 more');

    el.strings = {
      clear: 'Effacer',
      selectSelectedOverflow: '+{n} autres',
      removeWithContext: 'Supprimer {label}',
      noMatches: 'Aucun résultat',
      treeSelectSearchPlaceholder: 'Filtrer…',
      treeSelectSearchLabel: 'Rechercher une option',
      treeSelectTreeLabel: 'Arbre des options',
    } as typeof el.strings;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="clear-button"]')?.getAttribute('aria-label')).to.equal('Effacer');
    expect(el.shadowRoot!.querySelector('[part="search-input"]')?.getAttribute('placeholder')).to.equal('Filtrer…');
    expect(el.shadowRoot!.querySelector('[part="search-input"]')?.getAttribute('aria-label')).to.equal('Rechercher une option');
    expect(el.shadowRoot!.querySelector('[part="tree"]')?.getAttribute('aria-label')).to.equal('Arbre des options');
    expect(el.shadowRoot!.querySelector('[part~="tag-overflow"]')?.textContent?.trim()).to.equal('+1 autres');
    expect(
      el.shadowRoot!.querySelector('[part~="tag__remove-button"]')?.getAttribute('aria-label'),
    ).to.equal('Supprimer Design Systems');
  });

  it('survives hostile inputs (revoked proxy, throwing getters, sparse 1e7, cycles, __proto__) without throwing or hanging', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Safe"></lr-tree-select>`);

    // 1. Revoked proxy
    const revocable = Proxy.revocable([], {});
    revocable.revoke();
    expect(() => {
      el.nodes = revocable.proxy as unknown as LyraTreeSelectNode[];
    }).not.to.throw();
    expect(el.nodes.length).to.equal(0);

    expect(() => {
      el.values = revocable.proxy as unknown as string[];
    }).not.to.throw();
    expect(el.values.length).to.equal(0);

    // 2. Throwing getters
    const hostileNode = {};
    Object.defineProperty(hostileNode, 'id', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    expect(() => {
      el.nodes = [hostileNode as LyraTreeSelectNode, { id: 'ok', label: 'Safe Node' }];
    }).not.to.throw();
    expect(el.nodes.map((n) => n.id)).to.deep.equal(['ok']);

    // 3. Huge sparse array (1e7)
    const sparse = new Array(10_000_000) as LyraTreeSelectNode[];
    sparse[0] = { id: 'first', label: 'First' };
    expect(() => {
      el.nodes = sparse;
    }).not.to.throw();
    expect(el.nodes.map((n) => n.id)).to.deep.equal(['first']);

    const sparseValues = new Array(10_000_000) as string[];
    sparseValues[0] = 'first';
    expect(() => {
      el.values = sparseValues;
    }).not.to.throw();
    expect(el.values).to.deep.equal(['first']);

    // 4. Cyclic object graph
    const cyclic: Record<string, unknown> = { id: 'root', label: 'Root' };
    cyclic['children'] = [cyclic];
    expect(() => {
      el.nodes = [cyclic as unknown as LyraTreeSelectNode];
    }).not.to.throw();
    expect(el.nodes.length).to.equal(1);
    expect(el.nodes[0]?.children).to.equal(undefined);

    // 5. __proto__ payload
    const protoPayload = JSON.parse('[{"id":"__proto__","label":"Proto Safe"}]') as LyraTreeSelectNode[];
    expect(() => {
      el.nodes = protoPayload;
    }).not.to.throw();
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);
    expect(el.nodes[0]?.id).to.equal('__proto__');

    // 6. Non-array and null inputs, non-object entries, deep trees (>32), cyclic children array
    expect(() => {
      el.nodes = null as unknown as LyraTreeSelectNode[];
    }).not.to.throw();
    expect(el.nodes.length).to.equal(0);

    expect(() => {
      el.nodes = 42 as unknown as LyraTreeSelectNode[];
    }).not.to.throw();
    expect(el.nodes.length).to.equal(0);

    expect(() => {
      el.nodes = [null, 123, 'bad', [], { id: 'valid', label: 'Valid' }] as unknown as LyraTreeSelectNode[];
    }).not.to.throw();
    expect(el.nodes.map((n) => n.id)).to.deep.equal(['valid']);

    // Depth > 32 is safely bounded
    let deep: LyraTreeSelectNode = { id: 'd-40', label: 'Leaf 40' };
    for (let i = 39; i >= 0; i -= 1) {
      deep = { id: `d-${i}`, label: `Level ${i}`, children: [deep] };
    }
    expect(() => {
      el.nodes = [deep];
    }).not.to.throw();
    expect(el.nodes[0]?.id).to.equal('d-0');

    // Cyclic children array reference
    const sharedChildren: LyraTreeSelectNode[] = [];
    sharedChildren.push({ id: 'child-cycle', label: 'Child Cycle', children: sharedChildren });
    expect(() => {
      el.nodes = [{ id: 'parent-cycle', label: 'Parent Cycle', children: sharedChildren }];
    }).not.to.throw();
    expect(el.nodes[0]?.id).to.equal('parent-cycle');
  });

  it('respects reduced motion, forced colors, 320px responsive layout, and disconnect/reconnect cleanup', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="width: 320px;">
        <lr-tree-select
          label="Narrow field with a long label that wraps cleanly"
          multiple
          clearable
          .nodes=${SAMPLE_NODES}
          .values=${['ds', 'eng-be']}
        ></lr-tree-select>
      </div>
    `);
    const el = wrapper.querySelector<LyraTreeSelect>('lr-tree-select')!;
    expect(el.getBoundingClientRect().width).to.be.at.most(321);

    // Reduced motion via media query and data-lr-motion attribute
    await setReducedMotion('reduce');
    try {
      await el.show();
      await el.updateComplete;
      const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
      expect(getComputedStyle(popup).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }

    el.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    const expandIcon = el.shadowRoot!.querySelector<HTMLElement>('[part="expand-icon"]')!;
    expect(getComputedStyle(expandIcon).transitionDuration).to.equal('0s');
    el.removeAttribute('data-lr-motion');

    // Forced colors emulation
    if (await enterForcedColors()) {
      try {
        el.appearance = 'filled';
        await el.updateComplete;
        const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
        expect(getComputedStyle(trigger).borderTopStyle).to.not.equal('none');
      } finally {
        await setForcedColors('none');
      }
    }

    // Disconnect while open resets transient open state; setting open while detached + reconnecting works
    expect(el.open).to.equal(true);
    el.remove();
    expect(el.open).to.equal(false);
    el.open = true;
    await el.updateComplete;
    wrapper.appendChild(el);
    await el.updateComplete;
    expect(el.open).to.equal(true);
    await el.hide();

    // Document adoption into a same-origin iframe cleans up and rebinds cleanly
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      await el.show();
      await el.updateComplete;
      iframeDoc.body.appendChild(iframeDoc.adoptNode(el));
      await el.updateComplete;
      await el.hide();
    } finally {
      iframe.remove();
    }
  });

  it('exposes static validators, accessibleLabel, localized overflow digits, search-input height, and forced-colors contrast', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        multiple
        searchable
        locale="en-u-nu-arab"
        max-tag-count="1"
        .nodes=${SAMPLE_NODES}
        .values=${['ds', 'eng-be', 'ops-it']}
      ></lr-tree-select>
    `);
    const ctor = el.constructor as typeof LyraTreeSelect;
    expect(ctor.validators.length).to.be.greaterThan(0);

    // accessibleLabel property updates trigger aria-label directly.
    el.accessibleLabel = 'Teams';
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    expect(trigger.getAttribute('aria-label')).to.equal('Teams');

    // Overflow count formats digits via formatLocaleNumber under en-u-nu-arab.
    const overflow = el.shadowRoot!.querySelector('[part~="tag-overflow"]')!;
    expect(overflow.textContent ?? '').to.include(getNumberFormat('en-u-nu-arab').format(2));

    // Search input uses form-control height floor (>= 36px at default size m).
    await el.show();
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    expect(searchInput.getBoundingClientRect().height).to.be.at.least(36);

    // Forced-colors emulation preserves contrast on active/selected row descendants.
    if (await enterForcedColors()) {
      try {
        el.setAttribute('data-lr-motion', 'reduce');
        el.multiple = false;
        el.value = 'eng';
        await el.updateComplete;
        const activeRow = el.shadowRoot!.querySelector<HTMLElement>('[part~="node"][data-active]')!;
        const checkIcon = activeRow.querySelector<HTMLElement>('[part="check-icon"]');
        const toggle = activeRow.querySelector<HTMLElement>('[part="toggle"]');
        const rowColor = getComputedStyle(activeRow).color;
        if (checkIcon) expect(getComputedStyle(checkIcon).color).to.equal(rowColor);
        if (toggle) expect(getComputedStyle(toggle).color).to.equal(rowColor);
      } finally {
        await setForcedColors('none');
      }
    }
    await el.hide();
  });
});

describe('<lr-tree-select> value in multiple mode', () => {
  const mount = async (template: unknown): Promise<{ form: HTMLFormElement; el: LyraTreeSelect }> => {
    const form = await fixture<HTMLFormElement>(html`<form>${template}</form>`);
    return { form, el: form.querySelector<LyraTreeSelect>('lr-tree-select')! };
  };
  const submitted = (form: HTMLFormElement): FormDataEntryValue[] => new FormData(form).getAll('scopes');

  it('reads and writes the whole selection', async () => {
    const { form, el } = await mount(html`<lr-tree-select name="scopes" label="Scopes" multiple required .nodes=${SAMPLE_NODES}></lr-tree-select>`);
    expect(el.value).to.deep.equal([]);
    expect([submitted(form).length, el.checkValidity()]).to.deep.equal([0, false]);

    el.value = ['ds', 'ops-it'];
    await el.updateComplete;
    expect(el.value).to.deep.equal(['ds', 'ops-it']);
    expect(el.values).to.deep.equal(['ds', 'ops-it']);
    expect(submitted(form)).to.deep.equal(['ds', 'ops-it']);
    expect(el.checkValidity()).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part~="tag"]').length).to.equal(2);

    (el.value as string[]).push('eng-be');
    expect(el.value).to.deep.equal(['ds', 'ops-it']);
    el.value = 'eng-be';
    expect(el.value).to.deep.equal(['eng-be']);
    el.value = [];
    expect([el.value, el.checkValidity()]).to.deep.equal([[], false]);
    el.value = ['ds'];
    el.value = null;
    expect(el.value).to.deep.equal([]);
  });

  it('reports the whole selection in lr-input and lr-change', async () => {
    const { el } = await mount(html`<lr-tree-select name="scopes" label="Scopes" multiple .value=${['ds']} .nodes=${SAMPLE_NODES}></lr-tree-select>`);
    const details: unknown[] = [];
    el.addEventListener('lr-input', (event) => details.push(event.detail));
    el.addEventListener('lr-change', (event) => details.push(event.detail));
    await el.show();
    el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="eng"]')!.click();
    const detail = { value: ['ds', 'eng'], values: ['ds', 'eng'] };
    expect(details).to.deep.equal([detail, detail]);
  });

  it('resets to an array default and restores saved state', async () => {
    const { form, el } = await mount(html`<lr-tree-select name="scopes" label="Scopes" multiple value="eng-be" .nodes=${SAMPLE_NODES}></lr-tree-select>`);
    expect([el.value, el.defaultValue]).to.deep.equal([['eng-be'], ['eng-be']]);
    el.defaultValue = ['ds', 'ops-it'];
    expect(el.value).to.deep.equal(['ds', 'ops-it']);
    expect(el.hasAttribute('value')).to.equal(false);

    el.value = ['eng-be'];
    el.defaultValue = ['ds', 'ops-fin'];
    expect(el.value).to.deep.equal(['eng-be']);
    form.reset();
    await el.updateComplete;
    expect([el.value, el.defaultValue]).to.deep.equal([['ds', 'ops-fin'], ['ds', 'ops-fin']]);
    expect(submitted(form)).to.deep.equal(['ds', 'ops-fin']);

    el.defaultValues = ['ops-it', 'ds'];
    expect(el.defaultValue).to.deep.equal(['ops-it', 'ds']);
    el.defaultValue = ['ops-it', 'eng-be'];
    expect(el.defaultValues).to.deep.equal(['ops-it', 'eng-be']);
    form.reset();
    expect(el.value).to.deep.equal(['ops-it', 'eng-be']);
    for (const [write, expected] of [['ds', ['ds']], [null, []]] as const) {
      el.defaultValues = ['ops-it', 'ds'];
      el.defaultValue = write;
      expect([el.defaultValue, el.defaultValues]).to.deep.equal([expected, expected]);
      form.reset();
      expect(el.value).to.deep.equal(expected);
    }
    el.defaultValues = ['ops-it', 'ds'];
    el.setAttribute('value', 'eng-be');
    expect(el.defaultValue, 'the attribute does not replace defaultValues').to.deep.equal(['ops-it', 'ds']);

    const state = new FormData();
    state.append('scopes', 'ds');
    state.append('scopes', 'ops-it');
    el.formStateRestoreCallback(state, 'restore');
    expect(el.value).to.deep.equal(['ds', 'ops-it']);
    expect(submitted(form)).to.deep.equal(['ds', 'ops-it']);
  });

  it('preserves pristine and dirty selections when narrowing to one value', async () => {
    const { form, el } = await mount(html`<lr-tree-select name="scopes" label="Scope" .defaultValue=${['ds', 'ops-it']} .nodes=${SAMPLE_NODES}></lr-tree-select>`);
    await el.updateComplete;
    expect(el.values).to.deep.equal(['ds']);
    el.setAttribute('value', 'eng-be');
    expect(submitted(form)).to.deep.equal(['eng-be']);

    el.multiple = true;
    el.defaultValue = ['ds', 'ops-it'];
    form.reset();
    el.multiple = false;
    expect(submitted(form)).to.deep.equal(['ds']);
    el.defaultValue = 'ops-fin';
    expect(el.value).to.equal('ops-fin');

    el.multiple = true;
    el.value = ['ds', 'ops-it'];
    el.multiple = false;
    el.setAttribute('value', 'eng-be');
    expect(submitted(form)).to.deep.equal(['ds']);
    form.reset();
    expect(submitted(form)).to.deep.equal(['eng-be']);
  });

  it('keeps a string in single mode, also after an array was assigned', async () => {
    const { form, el } = await mount(html`<lr-tree-select name="scopes" label="Scope" value="eng-be" .nodes=${SAMPLE_NODES}></lr-tree-select>`);
    expect([el.value, el.defaultValue]).to.deep.equal(['eng-be', 'eng-be']);
    el.value = ['ds', 'ops-it'];
    expect([el.value, el.values]).to.deep.equal(['ds', ['ds']]);
    expect(submitted(form)).to.deep.equal(['ds']);
    form.reset();
    expect(el.value).to.equal('eng-be');
    el.multiple = true;
    expect([el.value, el.defaultValue]).to.deep.equal([['eng-be'], ['eng-be']]);
    el.defaultValues = ['ds', 'ops-it'];
    el.multiple = false;
    form.reset();
    expect([el.value, el.values, el.defaultValue]).to.deep.equal(['ds', ['ds'], 'ds']);
  });
});
