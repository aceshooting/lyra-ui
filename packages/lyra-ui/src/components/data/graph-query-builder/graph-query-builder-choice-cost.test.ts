import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder, GraphQueryTypeOption } from '../../lr-graph-query-builder.js';
import { measureArrayMembership } from '../../../../test/array-membership-cost.js';

type TypeRendering = {
  renderTypeFilter(kind: 'relationship' | 'node-type', options: readonly GraphQueryTypeOption[], selected: readonly string[], disabled: boolean): TemplateResult;
};

it('projects available types and selected labels with linear lookup work', async () => {
  const builder = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder></lr-graph-query-builder>`);
  const values = Array.from({ length: 96 }, (_, index) => `type-cost-${index}`);
  let reads = 0;
  const options: GraphQueryTypeOption[] = values.map((value, index) => ({
    get value() { reads++; return value; },
    label: `Type ${index}`,
  }));
  const selected = values.filter((_value, index) => index % 2 === 0).reverse();
  const internal = builder as unknown as TypeRendering;
  const measured = measureArrayMembership('type-cost-', () =>
    internal.renderTypeFilter('relationship', options, selected, false));
  const optionReads = reads;
  const rendered = await fixture<HTMLElement>(html`<div>${measured.value}</div>`);
  const available = [...rendered.querySelectorAll('[part="relationship-picker"] > lr-option')];
  const chips = [...rendered.querySelectorAll('[part="relationship-chips"] > lr-chip')];
  expect(available.map((option) => option.getAttribute('value'))).to.deep.equal(values.filter((_value, index) => index % 2 !== 0));
  expect(chips.map((chip) => chip.getAttribute('value'))).to.deep.equal(selected);
  expect(chips.map((chip) => chip.textContent?.trim())).to.deep.equal(selected.map((value) => `Type ${values.indexOf(value)}`));
  expect(optionReads).to.be.at.most(values.length * 4);
  expect(measured.comparisons).to.be.at.most(values.length * 2);
});

it('retains canonical first type labels, unknown chips and selected order', async () => {
  const builder = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder></lr-graph-query-builder>`);
  const options: GraphQueryTypeOption[] = [
    { value: 'same', label: 'First' }, { value: 'same', label: 'Later' },
    { value: 'raw' }, { value: 'raw', label: 'Unused' }, { value: 'available', label: 'Available' },
  ];
  const selected = ['same', 'missing', 'raw', 'same'];
  builder.nodeTypeOptions = options;
  builder.value = { startId: 'start', endId: '', relationshipTypes: [], nodeTypes: selected, direction: 'both', minHops: 1, maxHops: 1 };
  await builder.updateComplete;
  const chips = [...builder.shadowRoot!.querySelectorAll('[part="node-type-chips"] > lr-chip')];
  expect(chips.map((chip) => chip.textContent?.trim())).to.deep.equal(['First', 'missing', 'raw']);
  expect(builder.value.nodeTypes).to.deep.equal(['same', 'missing', 'raw']);
  expect([...builder.shadowRoot!.querySelectorAll('[part="node-type-picker"] > lr-option')].map((option) => option.getAttribute('value'))).to.deep.equal(['available']);
});

it('omits empty filter pickers on empty mount, restores focus on dangling chip removal, delegates saved actions, and lazily forwards aria-describedby', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <span id="gqb-desc">Graph search help</span>
      <lr-graph-query-builder></lr-graph-query-builder>
    </div>
  `);
  const builder = wrapper.querySelector<LyraGraphQueryBuilder>('lr-graph-query-builder')!;
  await builder.updateComplete;
  expect(builder.shadowRoot!.querySelector('[part="relationship-picker"]') === null).to.equal(true);
  expect(builder.shadowRoot!.querySelector('[part="node-type-picker"]') === null).to.equal(true);

  // Picker options hydrate through the delegated base listener.
  const minHops = builder.shadowRoot!.querySelector<HTMLElement>('[part="min-hops"]')!;
  expect(minHops.querySelectorAll('lr-option').length).to.equal(1);
  minHops.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  await builder.updateComplete;
  expect(minHops.querySelectorAll('lr-option').length).to.equal(6);

  // Removing a dangling chip when no options exist unmounts the picker and restores focus to a surviving control.
  builder.value = { startId: 'n1', endId: '', relationshipTypes: ['legacy'], nodeTypes: [], direction: 'both', minHops: 1, maxHops: 1 };
  await builder.updateComplete;
  const chip = builder.shadowRoot!.querySelector<HTMLElement>('[part="relationship-chips"] lr-chip')!;
  chip.focus();
  chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true, detail: { value: 'legacy' } }));
  await builder.updateComplete;
  expect(builder.shadowRoot!.querySelector('[part="relationship-picker"]') === null).to.equal(true);
  expect(builder.shadowRoot!.activeElement?.getAttribute('part')).to.be.oneOf(['direction', 'start-input']);

  // Delegated saved-query load and delete clicks resolve the matching item.
  const loaded: string[] = [];
  const deleted: string[] = [];
  builder.savedQueries = [{ id: 'q1', name: 'Org', query: { startId: 'a', endId: '', relationshipTypes: [], nodeTypes: [], direction: 'out', minHops: 1, maxHops: 2 } }];
  builder.addEventListener('lr-query-load', (e) => loaded.push((e as CustomEvent<{ queryId: string }>).detail.queryId));
  builder.addEventListener('lr-query-delete', (e) => deleted.push((e as CustomEvent<{ queryId: string }>).detail.queryId));
  await builder.updateComplete;
  builder.shadowRoot!.querySelector<HTMLButtonElement>('[part="saved-load-button"]')!.click();
  builder.shadowRoot!.querySelector<HTMLButtonElement>('[part="saved-delete-button"]')!.click();
  expect(loaded).to.deep.equal(['q1']);
  expect(deleted).to.deep.equal(['q1']);

  // Lazy host description activates only once aria-describedby is attached.
  builder.setAttribute('aria-describedby', 'gqb-desc');
  await waitUntil(() => {
    const base = builder.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: Element[] | null }>('[part="base"]')!;
    if (Reflect.has(base, 'ariaDescribedByElements')) {
      return (base.ariaDescribedByElements ?? []).some((el) => el.id === 'gqb-desc');
    }
    return (base.getAttribute('aria-describedby') ?? '').includes('gqb-desc');
  });
});
