import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-condition-builder.js';
import { nextId } from '../../../internal/a11y.js';
import type { ConditionBuilderField, ConditionBuilderValue, LyraConditionBuilder } from '../../lr-condition-builder.js';

const FIELDS: ConditionBuilderField[] = [{ name: 'name', type: 'string' }];
const row = (id: string) => ({ id, field: 'name', operator: 'eq' as const, value: id });
const nested = (id = 'inner', group = 'group'): ConditionBuilderValue =>
  ({ combinator: 'or', conditions: [row('outer')], groups: [{ id: group, combinator: 'and', conditions: [row(id)] }] });
const shape = (el: LyraConditionBuilder) =>
  [el.value.combinator, el.value.conditions.length, el.value.groups?.map(group => group.conditions.length) ?? []];

it('sends the whole model with lr-input, also when it holds very many selected options', () => {
  const options = Array.from({ length: 500 }, (_, index) => ({ value: `v${index}`, label: `V${index}` }));
  // Never connected: rendering 50,000 options is not the subject.
  const el = document.createElement('lr-condition-builder');
  el.fields = [{ name: 'kind', type: 'enum', options }];
  el.value = { combinator: 'and', conditions: Array.from({ length: 100 }, (_, index) =>
    ({ id: `c${index}`, field: 'kind', operator: 'in', value: options.map(option => option.value) })) };
  let detail: { readonly value: ConditionBuilderValue } | null = null;
  el.addEventListener('lr-input', event => { detail = event.detail; });
  el.addCondition();
  expect(detail === null).to.equal(false);
  const { value } = detail!;
  expect(value === el.value).to.equal(true);
  expect([value.conditions.length, (value.conditions[99]!.value as string[]).length]).to.deep.equal([101, 500]);
  expect(Object.isFrozen(detail) && Object.isFrozen(value.conditions[0]!.value)).to.equal(true);
});

it('gives new rows and groups ids that a restored value does not use', async () => {
  for (const [add, prefix] of [['addCondition', 'query-condition'], ['addGroup', 'query-group']] as const) {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="1" .fields=${FIELDS}></lr-condition-builder>`);
    const [, stem, count] = /^(.*?)(\d+)$/.exec(nextId(prefix))!;
    // The next ids of this page, as an earlier page could have saved them.
    const saved = Array.from({ length: 20 }, (_, index) => `${stem}${Number(count) + 1 + index}`);
    const restored = saved.map((id, index) => add === 'addGroup'
      ? { id, combinator: 'and' as const, conditions: [row(`c${index}`)] }
      : { id: `g${index}`, combinator: 'and' as const, conditions: [row(id)] });
    el.value = { combinator: 'and', conditions: [], groups: restored };
    el[add]();
    expect(el.value.groups!.slice(0, 20), add).to.deep.equal(restored);
    expect([el.value.conditions.length, el.value.groups!.length], add).to.deep.equal(add === 'addGroup' ? [0, 21] : [1, 20]);
  }
});

it('applies limits bound after the value to the whole value, and later reductions for good', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .value=${nested()} .maxDepth=${1}
    .fields=${FIELDS}></lr-condition-builder>`);
  expect(shape(el)).to.deep.equal(['or', 1, [1]]);

  el.maxDepth = 0;
  await el.updateComplete;
  el.maxDepth = 1;
  expect(shape(el), 'a reduction that was shown').to.deep.equal(['or', 1, []]);

  el.fixedCombinator = 'and';
  el.maxConditions = 1;
  el.value = nested();
  expect(shape(el), 'a read before the limits change').to.deep.equal(['and', 1, [0]]);
  el.maxConditions = 5;
  el.fixedCombinator = undefined;
  expect(shape(el)).to.deep.equal(['or', 1, [1]]);
  el.maxDepth = 0;
  await el.updateComplete;
  expect(shape(el), 'the last limits count').to.deep.equal(['or', 1, []]);

  const flat = Object.freeze({ combinator: 'and', conditions: [row('a')] }) as ConditionBuilderValue;
  el.value = flat;
  const read = el.value;
  el.maxDepth = 3;
  expect(el.value === read, 'an uncut value keeps its identity').to.equal(true);
});
