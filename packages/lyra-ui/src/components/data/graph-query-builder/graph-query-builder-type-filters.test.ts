import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder } from '../../lr-graph-query-builder.js';
import { RELATIONSHIP_OPTIONS, NODE_TYPE_OPTIONS, query } from '../../../../test/graph-query-builder-fixtures.js';

expectLocaleFallback('ar', ['fieldRequired', 'graphQueryBuilderLabel', 'graphQueryDirectionLabel', 'graphQueryEndLabel', 'graphQueryMaxHopsLabel', 'graphQueryMinHopsLabel', 'graphQueryNodeTypeLabel', 'graphQueryRelationshipTypeLabel', 'graphQueryRun', 'graphQuerySaveButton', 'graphQuerySaveNameLabel', 'graphQuerySavedQueriesLabel', 'graphQueryStartLabel', 'neighborDirectionBoth', 'neighborDirectionIn', 'neighborDirectionOut', 'noData', 'notInCatalog', 'select']);

describe('lr-graph-query-builder', () => {

  it('adds a relationship type via the picker, renders it as a removable chip, and excludes it from the picker afterwards', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector('[part="relationship-picker"]') as HTMLElement & { value: string };
    picker.value = 'works_for';
    picker.dispatchEvent(new Event('change'));
    await el.updateComplete;

    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
    const chips = el.shadowRoot!.querySelectorAll('[part="relationship-chips"] lr-chip');
    expect(chips.length).to.equal(1);
    expect(chips[0]!.textContent!.trim()).to.equal('Works for');
    const pickerOptions = (
      el.shadowRoot!.querySelector('[part="relationship-picker"]') as HTMLElement
    ).querySelectorAll('lr-option');
    expect(pickerOptions.length).to.equal(1);
    expect((pickerOptions[0] as HTMLElement).getAttribute('value')).to.equal('founded_by');
    // The picker itself resets back to its placeholder after adding.
    expect(picker.value).to.equal('');
  });

  it('removes a relationship type when its chip is removed', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
        .value=${query({ relationshipTypes: ['works_for', 'founded_by'] })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="relationship-chips"] lr-chip') as HTMLElement;
    setTimeout(() => chip.dispatchEvent(new CustomEvent('lr-remove', { detail: { value: 'works_for' } })));
    await oneEvent(el, 'lr-input');
    expect(el.value.relationshipTypes).to.deep.equal(['founded_by']);
  });

  it('moves focus to the adjacent chip when the focused relationship filter is removed', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
        .value=${query({ relationshipTypes: ['works_for', 'founded_by'] })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const chips = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="relationship-chips"] lr-chip');
    chips[0]!.focus();
    chips[0]!.dispatchEvent(
      new CustomEvent('lr-remove', {
        bubbles: true,
        composed: true,
        detail: { value: 'works_for' },
      })
    );
    await el.updateComplete;

    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.localName).to.equal('lr-chip');
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('value')).to.equal('founded_by');
  });

  it('moves focus to the matching picker when the focused final chip is removed', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .nodeTypeOptions=${NODE_TYPE_OPTIONS}
        .value=${query({ nodeTypes: ['person'] })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="node-type-chips"] lr-chip')!;
    chip.focus();
    chip.dispatchEvent(
      new CustomEvent('lr-remove', {
        bubbles: true,
        composed: true,
        detail: { value: 'person' },
      })
    );
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('node-type-picker');
  });

  it('adds and removes node types the same way as relationship types', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .nodeTypeOptions=${NODE_TYPE_OPTIONS}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector('[part="node-type-picker"]') as HTMLElement & { value: string };
    picker.value = 'person';
    picker.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.value.nodeTypes).to.deep.equal(['person']);

    const chip = el.shadowRoot!.querySelector('[part="node-type-chips"] lr-chip') as HTMLElement;
    setTimeout(() => chip.dispatchEvent(new CustomEvent('lr-remove', { detail: { value: 'person' } })));
    await oneEvent(el, 'lr-input');
    expect(el.value.nodeTypes).to.deep.equal([]);
  });

  it('renders an active filter chip for a type value missing from its options list (dangling reference), using the raw value as its label', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
        .value=${query({ relationshipTypes: ['no_longer_offered'] })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector('[part="relationship-chips"] lr-chip') as HTMLElement;
    expect(chip.textContent!.trim()).to.equal('no_longer_offered');
  });

  it('ignores an empty array-shaped selection from the single-value type picker', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
      ></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const picker = el.shadowRoot!.querySelector('[part="relationship-picker"]') as HTMLElement & {
      value: string | string[];
    };
    picker.value = [];
    picker.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.value.relationshipTypes).to.deep.equal([]);
    expect(picker.value).to.equal('');
  });

  it('add pickers ignore an empty selection and an already-active duplicate, for both relationship and node types', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
        .nodeTypeOptions=${NODE_TYPE_OPTIONS}
        .value=${query({
          relationshipTypes: ['works_for'],
          nodeTypes: ['person'],
        })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-input', () => (fired = true));

    const relPicker = el.shadowRoot!.querySelector('[part="relationship-picker"]') as HTMLElement & { value: string };
    relPicker.dispatchEvent(new Event('change')); // empty selection (picker left at its placeholder)
    relPicker.value = 'works_for'; // already active
    relPicker.dispatchEvent(new Event('change'));

    const nodePicker = el.shadowRoot!.querySelector('[part="node-type-picker"]') as HTMLElement & { value: string };
    nodePicker.dispatchEvent(new Event('change')); // empty selection
    nodePicker.value = 'person'; // already active
    nodePicker.dispatchEvent(new Event('change'));

    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
    expect(el.value.nodeTypes).to.deep.equal(['person']);
  });});
