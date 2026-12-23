import { expect } from '@open-wc/testing';
import {
  appendConditionToTree, appendGroupToTree, findConditionParentGroupId, findGroupDepth, findGroupParentGroupId,
  groupTreeExceedsDepth, hasGroupById, normalizeConditionBuilderValue, removeConditionFromTree, removeGroupFromTree, updateConditionInTree, updateTreeCombinator,
} from './condition-builder-model.js';
import type { ConditionBuilderCondition, ConditionBuilderValue } from './condition-builder-model.js';

const condition = (id: string): ConditionBuilderCondition => ({ id, field: 'f', operator: 'eq', value: id }) as ConditionBuilderCondition;
const tree: ConditionBuilderValue = {
  combinator: 'and', conditions: [condition('c0')],
  groups: [
    { id: 'plain', combinator: 'and', conditions: [] },
    { id: 'outer', combinator: 'and', conditions: [condition('c1')],
      groups: [{ id: 'inner', combinator: 'or', conditions: [condition('c2')] }] },
  ],
} as ConditionBuilderValue;
const flat: ConditionBuilderValue = { combinator: 'and', conditions: [] } as ConditionBuilderValue;
const outer = (value: ConditionBuilderValue) => value.groups!.find(group => group.id === 'outer')!;
const inner = (value: ConditionBuilderValue) => outer(value).groups![0]!;

describe('condition builder nested groups', () => {
  it('locates groups and conditions at every depth', () => {
    expect([hasGroupById(tree, 'inner'), hasGroupById(tree, 'none')]).to.deep.equal([true, false]);
    expect([findGroupDepth(tree, 'outer'), findGroupDepth(tree, 'inner'), findGroupDepth(tree, 'none')]).to.deep.equal([1, 2, -1]);
    expect(['c0', 'c1', 'c2', 'none'].map(id => findConditionParentGroupId(tree, id))).to.deep.equal([null, 'outer', 'inner', undefined]);
    expect(['outer', 'inner', 'none'].map(id => findGroupParentGroupId(tree, id))).to.deep.equal([null, 'outer', undefined]);
    expect([findConditionParentGroupId(flat, 'x'), findGroupParentGroupId(flat, 'x')]).to.deep.equal([undefined, undefined]);
    expect([groupTreeExceedsDepth(tree, 1), groupTreeExceedsDepth(tree, 2)]).to.deep.equal([true, false]);
  });

  it('edits a nested group without changing its siblings or the input', () => {
    const before = JSON.stringify(tree);
    expect(inner(updateTreeCombinator(tree, 'and', 'inner')).combinator).to.equal('and');
    expect(updateTreeCombinator(tree, 'or').combinator).to.equal('or');
    expect(inner(appendConditionToTree(tree, condition('n'), 'inner')).conditions.map(c => c.id)).to.deep.equal(['c2', 'n']);
    expect(inner(removeConditionFromTree(tree, 'c2')).conditions.length).to.equal(0);
    expect(inner(updateConditionInTree(tree, 'c2', c => ({ ...c, value: 'z' }))).conditions[0]!.value).to.equal('z');
    const added = appendGroupToTree(tree, { id: 'leaf', combinator: 'and', conditions: [] }, 'inner');
    expect(findGroupDepth(added, 'leaf')).to.equal(3);
    expect('groups' in outer(removeGroupFromTree(tree, 'inner'))).to.equal(false);
    expect(appendConditionToTree(tree, condition('n'), 'plain').groups![0]).to.have.property('conditions').with.lengthOf(1);
    expect(JSON.stringify(tree)).to.equal(before);
    for (const same of [
      updateTreeCombinator(flat, 'or', 'x'), appendConditionToTree(flat, condition('n'), 'x'),
      appendGroupToTree(flat, { id: 'g', combinator: 'and', conditions: [] }, 'x'), removeGroupFromTree(flat, 'x'),
    ]) expect(same).to.equal(flat);
  });
});

it('drops unreadable nested group records and appends or locates groups at any depth', () => {
  const sparse: unknown[] = [null, , { id: '  ' }, { id: 'g', conditions: [] }, { id: 'g' }];
  Object.defineProperty(sparse, 5, { enumerable: true, get: () => { throw new Error('unsafe'); } });
  const value = normalizeConditionBuilderValue({ groups: sparse }, 10, 'or', 3);
  expect(value.groups!.map((group) => [group.id, group.combinator])).to.deep.equal([['g', 'or']]);
  const appended = appendGroupToTree(flat, { id: 'first', combinator: 'and', conditions: [] });
  expect(appended.groups!.map((group) => group.id)).to.deep.equal(['first']);
  const deep = appendGroupToTree(tree, { id: 'leaf', combinator: 'and', conditions: [] }, 'inner');
  expect(findGroupParentGroupId(deep, 'leaf')).to.equal('inner');
  expect(findGroupParentGroupId(deep, 'missing')).to.equal(undefined);
});
