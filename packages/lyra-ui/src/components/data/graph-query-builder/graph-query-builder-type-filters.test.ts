import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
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
    setTimeout(() => chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true, detail: { value: 'works_for' } })));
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
    setTimeout(() => chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true, detail: { value: 'person' } })));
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
  });

  it('delegates saved-list clicks and chip-group removals across nested targets, gaps, and disabled guards', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`
      <lr-graph-query-builder
        .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
        .nodeTypeOptions=${NODE_TYPE_OPTIONS}
        .value=${query({ relationshipTypes: ['works_for'], nodeTypes: ['person'] })}
        .savedQueries=${[
          {
            id: 'q1',
            name: 'Org paths',
            query: query({
              startId: 'org-1',
              relationshipTypes: ['works_for'],
              nodeTypes: ['person'],
              minHops: 1,
              maxHops: 2,
            }),
          },
          { id: 'q2', name: 'People', query: query({ startId: 'person-1', minHops: 1, maxHops: 3 }) },
        ]}
      ></lr-graph-query-builder>
    `);
    await el.updateComplete;

    const loaded: string[] = [];
    const deleted: string[] = [];
    el.addEventListener('lr-query-load', (event) => loaded.push((event as CustomEvent<{ queryId: string }>).detail.queryId));
    el.addEventListener('lr-query-delete', (event) => deleted.push((event as CustomEvent<{ queryId: string }>).detail.queryId));

    const savedList = el.shadowRoot!.querySelector<HTMLElement>('[part="saved-list"]')!;
    const savedItems = Array.from(savedList.querySelectorAll<HTMLElement>('[part="saved-item"]'));

    // Clicking list or item gaps is a no-op.
    savedList.click();
    savedItems[0]!.click();
    expect([loaded, deleted]).to.deep.equal([[], []]);

    // Clicking nested <bdi> inside saved-load-button and nested <svg> inside saved-delete-button delegates cleanly.
    const loadBtn = savedItems[0]!.querySelector<HTMLButtonElement>('[part="saved-load-button"]')!;
    const loadBdi = loadBtn.querySelector('bdi')!;
    loadBdi.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(loaded).to.deep.equal(['q1']);
    expect(el.value.startId).to.equal('org-1');

    const deleteBtn = savedItems[1]!.querySelector<HTMLButtonElement>('[part="saved-delete-button"]')!;
    const deleteSvg = deleteBtn.querySelector('svg')!;
    deleteSvg.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(deleted).to.deep.equal(['q2']);

    // Clicking a disabled saved-list button (or its child) is ignored.
    loadBtn.disabled = true;
    loadBdi.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    deleteBtn.disabled = true;
    deleteSvg.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect([loaded, deleted]).to.deep.equal([['q1'], ['q2']]);
    await el.updateComplete;

    // Delegated chip-group @lr-remove ignores stray container events and disabled chips, then removes live chips.
    const relGroup = el.shadowRoot!.querySelector<HTMLElement>('[part="relationship-chips"]')!;
    const relChip = relGroup.querySelector<HTMLElement>('lr-chip')!;
    relGroup.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true, detail: { value: 'works_for' } }));
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);

    relChip.setAttribute('disabled', '');
    relChip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true, detail: { value: 'works_for' } }));
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
    relChip.removeAttribute('disabled');

    relChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.value.relationshipTypes).to.deep.equal([]);

    const nodeChip = el.shadowRoot!.querySelector<HTMLElement>('[part="node-type-chips"] lr-chip')!;
    nodeChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.value.nodeTypes).to.deep.equal([]);
  });
});

for (const [part, option, key] of [
  ['relationship-picker', 'relationshipTypeOptions', 'relationshipTypes'],
  ['node-type-picker', 'nodeTypeOptions', 'nodeTypes'],
] as const) {
  it(`offers no further type in ${part} once the query holds 500`, async () => {
    const types = Array.from({ length: 500 }, (_, index) => `t${index}`);
    const el = document.createElement('lr-graph-query-builder');
    el[option] = [{ value: 'extra', label: 'Extra' }];
    el.value = query({ [key]: types });
    // Not displayed: 500 chips need no layout here.
    const host = await fixture<HTMLDivElement>(html`<div style="display: none"></div>`);
    host.append(el);
    await el.updateComplete;
    let events = 0;
    for (const name of ['lr-input', 'lr-change']) el.addEventListener(name, () => { events++; });
    const picker = el.shadowRoot!.querySelector<HTMLElement & { value: string; disabled: boolean }>(`[part="${part}"]`)!;
    expect(picker.disabled).to.equal(true);
    picker.value = 'extra';
    picker.dispatchEvent(new Event('change'));
    expect([events, el.value[key].length]).to.deep.equal([0, 500]);
    el.value = query({ [key]: types.slice(1) });
    await el.updateComplete;
    expect(picker.disabled).to.equal(false);
  }).timeout(20_000);
}

for (const [part, option, key] of [
  ['relationship-picker', 'relationshipTypeOptions', 'relationshipTypes'],
  ['node-type-picker', 'nodeTypeOptions', 'nodeTypes'],
] as const) {
  it(`moves the focus from ${part} to the new chip when the 500th type fills it`, async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder></lr-graph-query-builder>`);
    el[option] = [{ value: 'extra', label: 'Extra' }];
    el.value = query({ [key]: Array.from({ length: 499 }, (_, index) => `t${index}`) });
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector<HTMLElement & { value: string; disabled: boolean; updateComplete: Promise<unknown> }>(`[part="${part}"]`)!;
    await picker.updateComplete;
    picker.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal(part);
    picker.value = 'extra';
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => picker.disabled, 'the picker is full');
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('value') === 'extra', 'the new chip has no focus');
  }).timeout(20_000);
}

it('ignores removal of stale chips after a same-task query replacement', async () => {
  const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder
    .value=${query({ relationshipTypes: ['works_for'], nodeTypes: ['person'] })}
  ></lr-graph-query-builder>`);
  const chips = el.shadowRoot!.querySelectorAll('lr-chip');
  expect(chips.length).to.equal(2);
  const events: string[] = [];
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
  el.value = query({ nodeTypes: ['company'] });
  for (const chip of chips) chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(events).to.deep.equal([]);
  expect(el.value.nodeTypes).to.deep.equal(['company']);
});
