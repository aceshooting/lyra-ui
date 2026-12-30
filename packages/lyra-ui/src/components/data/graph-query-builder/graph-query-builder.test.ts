import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder, GraphQueryTypeOption, GraphQuerySavedItem } from '../../lr-graph-query-builder.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { RELATIONSHIP_OPTIONS, NODE_TYPE_OPTIONS, query } from '../../../../test/graph-query-builder-fixtures.js';

expectLocaleFallback('ar', ['fieldRequired', 'graphQueryBuilderLabel', 'graphQueryDirectionLabel', 'graphQueryEndLabel', 'graphQueryMaxHopsLabel', 'graphQueryMinHopsLabel', 'graphQueryNodeTypeLabel', 'graphQueryRelationshipTypeLabel', 'graphQueryRun', 'graphQuerySaveButton', 'graphQuerySaveNameLabel', 'graphQuerySavedQueriesLabel', 'graphQueryStartLabel', 'neighborDirectionBoth', 'neighborDirectionIn', 'neighborDirectionOut', 'noData', 'notInCatalog', 'select']);

describe('lr-graph-query-builder', () => {
  it('renders the path fields, direction select, and an empty saved-queries list', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="start-input"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="end-input"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="min-hops"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="max-hops"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="direction"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="saved-empty"]')!.textContent).to.equal('No data');
  });

  it('projects its unconditional start-anchor requirement to the nested input owner', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder disabled></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const start = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement & {
      required: boolean;
      input?: HTMLInputElement;
    };
    await (start as unknown as { updateComplete: Promise<unknown> }).updateComplete;

    expect(start.required).to.be.true;
    expect(start.input?.required).to.be.true;
    expect(start.input?.getAttribute('aria-required')).to.equal('true');
  });

  it('forwards a host click to the first rendered field', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    await el.updateComplete;

    el.click();

    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('start-input');
  });

  it('forwards host focus and blur to the live owned field and rejects synchronous disablement', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset><lr-graph-query-builder></lr-graph-query-builder></fieldset>
    `);
    const el = fieldset.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    const start = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement;

    el.focus({ preventScroll: true });
    expect(el.shadowRoot!.activeElement === start).to.be.true;
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.be.true;

    fieldset.disabled = true;
    el.focus();
    el.click();
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it('walks the whole fallback focus-target chain without throwing before the first render populates any control', () => {
    const el = document.createElement('lr-graph-query-builder') as LyraGraphQueryBuilder;
    document.body.appendChild(el);
    try {
      // The shadow root exists (attached in the constructor) but is still empty -- Lit's first
      // render is scheduled as a microtask, not run synchronously here -- so every `||` fallback in
      // focusFirstControl() (end-input, min-hops, max-hops, direction, save-name-input) is walked
      // and comes up empty, landing on a safe no-op instead of throwing. Public focus() queues
      // until that render, so the chain is driven directly.
      const chain = el as unknown as { focusFirstControl(options?: FocusOptions): void };
      expect(() => chain.focusFirstControl()).to.not.throw();
      expect(document.activeElement === el).to.be.false;
    } finally {
      el.remove();
    }
  });

  it('emits lr-input with the full value when the start-entity input changes', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const startInput = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement;
    setTimeout(() => startInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'node-1' } })));
    const ev = await oneEvent(el, 'lr-input');
    expect(ev.detail.value.startId).to.equal('node-1');
    expect(el.value.startId).to.equal('node-1');
  });

  it('emits one host lr-input event for one bubbling child lr-input event', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    const startInput = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement;
    let count = 0;
    el.addEventListener('lr-input', () => count++);

    startInput.dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value: 'node-1' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;

    expect(count).to.equal(1);
  });

  it('emits lr-input when the end-entity input changes', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const endInput = el.shadowRoot!.querySelector('[part="end-input"]') as HTMLElement;
    setTimeout(() => endInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'node-2' } })));
    const ev = await oneEvent(el, 'lr-input');
    expect(ev.detail.value.endId).to.equal('node-2');
  });

  it('updates minHops/maxHops when the hop selects change', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const minSelect = el.shadowRoot!.querySelector('[part="min-hops"]') as HTMLElement & { value: string };
    minSelect.value = '2';
    minSelect.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.value.minHops).to.equal(2);

    const maxSelect = el.shadowRoot!.querySelector('[part="max-hops"]') as HTMLElement & { value: string };
    maxSelect.value = '3';
    maxSelect.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.value.maxHops).to.equal(3);
  });

  it('keeps the max-hops picker in sync with a value.maxHops beyond the default hop-limit (regression)', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    // hop-limit defaults to 6, so a maxHops of 8 (still a valid GraphQuery -- see
    // normalizeGraphQuery's [1, 20] clamp) has no corresponding <lr-option> unless hopOptions()
    // widens itself to include it.
    el.value = query({ maxHops: 8 });
    await el.updateComplete;
    const maxSelect = el.shadowRoot!.querySelector('[part="max-hops"]') as HTMLElement;
    const options = [...maxSelect.querySelectorAll('lr-option')] as (HTMLElement & {
      value: string;
      selected: boolean;
    })[];
    const eight = options.find((o) => o.value === '8');
    expect(eight != null, 'expected an <lr-option value="8"> even though hop-limit defaults to 6').to.equal(true);
    expect(eight!.selected).to.be.true;
  });

  it('changes direction via the direction select', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const direction = el.shadowRoot!.querySelector('[part="direction"]') as HTMLElement & { value: string };
    direction.value = 'out';
    direction.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.value.direction).to.equal('out');
  });

  it('is invalid until startId is set, and becomes valid once it is', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
    setTimeout(() => {
      el.value = query({ startId: 'node-1' });
    });
    const ev = await oneEvent(el, 'lr-validity-change');
    expect(ev.detail.valid).to.be.true;
  });

  it('is invalid when minHops exceeds maxHops', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .value=${query({ startId: 'node-1', minHops: 3, maxHops: 1 })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
    expect(el.errors['max-hops']).to.exist;
  });

  it('projects explicit valid and invalid states onto the group role', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .value=${query({ startId: 'node-1' })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    expect(group.getAttribute('role')).to.equal('group');
    expect(group.getAttribute('aria-invalid')).to.equal('false');

    el.setCustomValidity('No graph is loaded for that tenant.');
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
    expect(group.getAttribute('aria-invalid')).to.equal('true');

    el.setCustomValidity('');
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
    expect(group.getAttribute('aria-invalid')).to.equal('false');
  });

  it('clone-owns and freezes model, option, and saved-query inputs with unique actionable ids', async () => {
    const model = query({ relationshipTypes: ['works_for'], nodeTypes: ['person'] });
    const options: GraphQueryTypeOption[] = [
      { value: '', label: 'Missing identity' },
      { value: '   ', label: 'Blank identity' },
      { value: 'person', label: 'Person' },
    ];
    const saved: GraphQuerySavedItem[] = [
      { id: '', name: 'Missing identity', query: model },
      { id: '   ', name: 'Blank identity', query: model },
      { id: 'same', name: 'First', query: model },
      { id: 'same', name: 'Duplicate', query: query({ startId: 'other' }) },
    ];
    const el = (await fixture(html`
      <lr-graph-query-builder
        .value=${model}
        .nodeTypeOptions=${options}
        .savedQueries=${saved}
      ></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;

    (model.relationshipTypes as string[]).push('mutated');
    (options[2] as { label?: string }).label = 'Mutated';
    saved.push({ id: 'later', name: 'Later', query: query() });
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
    expect(el.nodeTypeOptions).to.have.length(1);
    expect(el.nodeTypeOptions[0]!.label).to.equal('Person');
    expect(el.savedQueries).to.have.length(1);
    expect(Object.isFrozen(el.value)).to.equal(true);
    expect(Object.isFrozen(el.nodeTypeOptions)).to.equal(true);
    expect(Object.isFrozen(el.nodeTypeOptions[0]!)).to.equal(true);
    expect(Object.isFrozen(el.savedQueries[0]!.query)).to.equal(true);
  });

  it('normalizes malformed option and saved-query collections while retaining unlabeled values', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    el.relationshipTypeOptions = [
      null,
      ['nested'],
      { value: 'works_for' },
    ] as unknown as readonly GraphQueryTypeOption[];
    el.savedQueries = [
      null,
      ['nested'],
      { id: 'valid', name: 'Valid query', query: query({ startId: 'node-1' }) },
    ] as unknown as readonly GraphQuerySavedItem[];
    await el.updateComplete;

    expect(el.relationshipTypeOptions).to.deep.equal([{ value: 'works_for' }]);
    expect(el.savedQueries.map((item) => item.id)).to.deep.equal(['valid']);
    expect(
      el.shadowRoot!.querySelector('[part="relationship-picker"] lr-option')!.textContent
    ).to.equal('works_for');

    el.relationshipTypeOptions = null as unknown as readonly GraphQueryTypeOption[];
    el.savedQueries = null as unknown as readonly GraphQuerySavedItem[];
    await el.updateComplete;
    expect(el.relationshipTypeOptions).to.deep.equal([]);
    expect(el.savedQueries).to.deep.equal([]);
  });

  it('disables every interactive part when disabled', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder disabled .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(
      (
        el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement & {
          disabled: boolean;
        }
      ).disabled
    ).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="run-button"]') as HTMLButtonElement).disabled).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part="relationship-picker"]') as HTMLElement & { disabled: boolean }).disabled
    ).to.be.true;

    let fired = false;
    el.addEventListener('lr-input', () => (fired = true));
    const startInput = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement;
    startInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'node-1' } }));
    expect(fired).to.be.false;
  });

  it('changes hop select option count when hop-limit is set', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder hop-limit="3"></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const options = (el.shadowRoot!.querySelector('[part="min-hops"]') as HTMLElement).querySelectorAll('lr-option');
    expect(options.length).to.equal(3);
  });

  it('locale-formats visible hop option labels while preserving machine values', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder locale="ar" hop-limit="3"></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    const options = [
      ...(el.shadowRoot!.querySelector('[part="min-hops"]') as HTMLElement).querySelectorAll('lr-option'),
    ] as Array<HTMLElement & { value: string }>;
    expect(options.map((option) => option.value)).to.deep.equal(['1', '2', '3']);
    expect(options.map((option) => option.textContent)).to.deep.equal(
      [1, 2, 3].map((value) => new Intl.NumberFormat('ar').format(value))
    );
  });

  it('renders a .strings override for graphQueryRun and the shared fieldRequired key', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .strings=${{
          graphQueryRun: 'Lancer',
          fieldRequired: 'Ce champ est requis.',
        }}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="run-button"]')!.textContent!.trim()).to.equal('Lancer');
    el.reportValidity();
    await el.updateComplete;
    const startInput = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement & { errorText: string };
    expect(startInput.errorText).to.equal('Ce champ est requis.');
  });

  it('renders correctly under dir="rtl"', async () => {
    const el = (await fixture(
      html`<div dir="rtl">
        <lr-graph-query-builder .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}></lr-graph-query-builder>
      </div>`
    )) as HTMLElement;
    const builder = el.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await builder.updateComplete;
    expect(builder.shadowRoot!.querySelector('[part="base"]')).to.exist;
    expect(
      (builder as unknown as { effectiveDirection: string }).effectiveDirection
    ).to.equal('rtl');
  });

  it('registers every composed sibling control as a side effect of importing lr-graph-query-builder.js (regression)', async () => {
    expect(customElements.get('lr-select')).to.exist;
    expect(customElements.get('lr-option')).to.exist;
    expect(customElements.get('lr-input')).to.exist;
    expect(customElements.get('lr-chip')).to.exist;
    expect(customElements.get('lr-chip-group')).to.exist;
  });

  it('is accessible in a populated state (active filters, saved queries, revealed error)', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query({ startId: 'node-9' }) }];
    const el = (await fixture(
      html`<lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
        .nodeTypeOptions=${NODE_TYPE_OPTIONS}
        .savedQueries=${saved}
        .value=${query({
          relationshipTypes: ['works_for'],
          nodeTypes: ['person'],
        })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="relationship-chips"] lr-chip').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="saved-item"]')).to.exist;
    await expect(el).to.be.accessible();
  });

  it('renders complete outer label, hint, and error chrome with matching slots and descriptions', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder label="Graph path" hint="Choose a path" error-text="Query invalid">
        <span slot="hint"> with care</span>
      </lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;

    expect(label.textContent).to.contain('Graph path');
    expect(hint.textContent).to.contain('Choose a path');
    expect(error.textContent).to.contain('Query invalid');
    expect(base.getAttribute('aria-describedby')).to.include(hint.id);
    expect(base.getAttribute('aria-describedby')).to.include(error.id);
    expect(el.shadowRoot!.querySelector('slot[name="label"]')).to.exist;
    expect(el.shadowRoot!.querySelector('slot[name="hint"]')).to.exist;
    expect(el.shadowRoot!.querySelector('slot[name="error"]')).to.exist;
  });

  it('exposes the shared form-control-label part alongside the compatibility label part', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder label="Graph path"></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const shared = el.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement | null;
    const alias = el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement | null;
    expect(shared, 'form-control-label part').to.exist;
    expect(alias, 'label part').to.exist;
    expect(shared === alias, 'one element carries both part tokens').to.be.true;
    expect(shared!.textContent).to.contain('Graph path');
    // The stylesheet's own `[part~='label']` font-weight rule must still resolve against the
    // now-two-token part value -- a stale exact-match `[part='label']` selector would silently
    // stop applying, leaving the label at the ordinary (non-semibold) weight the hint uses.
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    expect(Number(getComputedStyle(shared!).fontWeight)).to.be.greaterThan(
      Number(getComputedStyle(hint).fontWeight),
    );
  });

  it('projects a host aria-describedby onto the internal role="group" owner', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="external-note">External note</span>
        <lr-graph-query-builder aria-describedby="external-note"></lr-graph-query-builder>
      </div>
    `);
    const el = wrapper.querySelector<LyraGraphQueryBuilder>('lr-graph-query-builder')!;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement & {
      ariaDescribedByElements?: readonly Element[] | null;
    };
    const note = wrapper.querySelector<HTMLElement>('#external-note')!;

    expect(el.getAttribute('aria-describedby')).to.equal('external-note');
    if (!('ariaDescribedByElements' in base)) {
      // Engines without cross-shadow element-reference reflection cannot serialize the host id
      // into this shadow root; the host source remains intact and the bridge fails closed.
      return;
    }
    const described = [...(base.ariaDescribedByElements ?? [])];
    expect(described).to.include(note);
  });

  it('marks the start field as touched on blur, revealing its error only once (already-touched guard)', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const startInput = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement & { errorText: string };
    expect(startInput.errorText).to.equal('');
    startInput.dispatchEvent(new Event('blur'));
    await el.updateComplete;
    expect(startInput.errorText).to.equal('This field is required.');
    // A second blur hits the already-touched guard and is a no-op.
    startInput.dispatchEvent(new Event('blur'));
    await el.updateComplete;
    expect(startInput.errorText).to.equal('This field is required.');
  });

  it('guards runQuery/saveQuery/loadQuery/deleteQuery against being invoked while disabled', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query({ startId: 'node-9' }) }];
    const el = (await fixture(
      html`<lr-graph-query-builder
        disabled
        .savedQueries=${saved}
        .value=${query({ startId: 'node-1' })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;

    let runFired = false;
    let saveFired = false;
    let loadFired = false;
    let deleteFired = false;
    el.addEventListener('lr-query-run', () => (runFired = true));
    el.addEventListener('lr-query-save', () => (saveFired = true));
    el.addEventListener('lr-query-load', () => (loadFired = true));
    el.addEventListener('lr-query-delete', () => (deleteFired = true));

    // These handlers are only reachable through their (correctly disabled) buttons in the UI;
    // called directly here to exercise the defensive effectiveDisabled guard each one starts with.
    const internal = el as unknown as {
      runQuery(): void;
      saveQuery(): void;
      loadQuery(item: GraphQuerySavedItem): void;
      deleteQuery(item: GraphQuerySavedItem): void;
    };
    internal.runQuery();
    internal.saveQuery();
    internal.loadQuery(saved[0]!);
    internal.deleteQuery(saved[0]!);

    expect(runFired).to.be.false;
    expect(saveFired).to.be.false;
    expect(loadFired).to.be.false;
    expect(deleteFired).to.be.false;
  });

  it('saveQuery no-ops when the save name is blank, even called directly (defensive guard behind the disabled save button)', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-query-save', () => (fired = true));
    (el as unknown as { saveQuery(): void }).saveQuery();
    expect(fired).to.be.false;
  });

  // Asserted through getComputedStyle on a really hovered/pressed element rather than by grepping
  // the stylesheet: the previous version of this test matched `filter: brightness` in the CSS text,
  // which kept passing while proving nothing about what the button actually renders.
  for (const part of ['run-button', 'save-button'] as const) {
    it(`renders a hover fill on ${part}, and a pressed fill distinct from both`, async () => {
      const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
      el.shadowRoot!.querySelector('[part="save-name-input"]')!.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Saved' } }));
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      button.scrollIntoView();
      const resting = getComputedStyle(button).backgroundColor;
      const rect = button.getBoundingClientRect();
      const position: [number, number] = [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ];
      try {
        await sendMouse({ type: 'move', position });
        await waitUntil(
          () => getComputedStyle(button).backgroundColor !== resting,
          `${part} hover paint did not settle`,
        );
        const hovered = getComputedStyle(button).backgroundColor;
        expect(hovered, 'hovered fill must differ from the resting one').to.not.equal(resting);
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => {
            const current = getComputedStyle(button).backgroundColor;
            return current !== hovered && current !== resting;
          },
          `${part} pressed paint did not settle`,
        );
        const pressed = getComputedStyle(button).backgroundColor;
        expect(pressed, 'pressed fill must differ from the hovered one').to.not.equal(hovered);
        expect(pressed, 'pressed fill must differ from the resting one').to.not.equal(resting);
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    });
  }

  it('names the role="group" region with the same localized default its visible label shows when unset', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement;
    expect(base.getAttribute('role')).to.equal('group');
    // A plain aria-label, not aria-labelledby, so an external <label for> can still name the region.
    expect(base.getAttribute('aria-label')).to.equal('Graph query builder');
    expect(base.hasAttribute('aria-labelledby')).to.equal(false);
    expect(label.textContent!.trim()).to.equal('Graph query builder');
  });

  it('names the region from the label property when set and no host aria-label is present', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder label="Path filter"></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement;
    expect(base.hasAttribute('aria-label')).to.equal(false);
    expect(base.getAttribute('aria-labelledby')).to.equal(label.id);
    expect(label.textContent!.trim()).to.equal('Path filter');
  });

  it('uses slotted visible label content as the group name when no host aria-label exists', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder><span slot="label">Find related accounts</span></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement;
    const slot = label.querySelector('slot') as HTMLSlotElement;
    expect(base.hasAttribute('aria-label')).to.equal(false);
    expect(base.getAttribute('aria-labelledby')).to.equal(label.id);
    expect(slot.assignedNodes({ flatten: true }).map((node) => node.textContent).join('').trim())
      .to.equal('Find related accounts');
  });

  it('a host-level aria-label attribute wins over both the label property and the localized default', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder aria-label="Custom region name" label="Path filter"></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Custom region name');
  });

  it('defers unselected option and empty chip-group DOM on empty mount and hydrates pickers on focus/open', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-option').length).to.equal(3);
    expect(el.shadowRoot!.querySelectorAll('lr-chip-group').length).to.equal(0);

    const minHops = el.shadowRoot!.querySelector('[part="min-hops"]') as HTMLElement;
    minHops.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(minHops.querySelectorAll('lr-option').length).to.equal(6);

    const direction = el.shadowRoot!.querySelector('[part="direction"]') as HTMLElement;
    direction.dispatchEvent(new CustomEvent('lr-show', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(direction.querySelectorAll('lr-option').length).to.equal(3);
  });
});

it('uses a custom validity message verbatim, survives an unserializable value and returns removal focus', async () => {
  const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder></lr-graph-query-builder>`);
  el.setCustomValidity('Pick an anchor');
  expect([el.validity.customError, el.validationMessage]).to.deep.equal([true, 'Pick an anchor']);
  el.setCustomValidity(null as never);
  expect(el.validity.customError).to.equal(false);
  el.disabled = true;
  el.disabled = false;
  el.savedQueries = [{ id: 'one', name: 'One', query: query() }, { id: 'two', name: 'Two', query: query() }] as GraphQuerySavedItem[];
  await el.updateComplete;
  const loads = (): HTMLElement[] => Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="saved-load-button"]'));
  await focusByKeyboard(loads()[1]!);
  el.savedQueries = el.savedQueries.slice(0, 1);
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement?.closest<HTMLElement>('[data-query-id]')?.dataset['queryId'] === 'one');
});

it('tells about cut lists of which no entry could be used', async () => {
  const blank = (length: number) => Array.from({ length }, () => ({ id: '', value: '', name: '', query: {} }));
  const el = (await fixture(html`<lr-graph-query-builder
    .relationshipTypeOptions=${blank(501)} .savedQueries=${blank(201)}></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="saved-empty"]') !== null).to.equal(true);
  expect([...el.shadowRoot!.querySelectorAll('[part="limit"]')].map((note) => note.textContent)).to.deep.equal([
    'Only the first 500 items are shown.', 'Only the first 200 items are shown.',
  ]);
});
