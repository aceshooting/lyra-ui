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

describe('limits after a prefix of blank ids', () => {
  const notes = (el: LyraConditionBuilder) =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="limit"]'), note => note.textContent);
  const group = (id: string) => ({ id, combinator: 'and' as const, conditions: [] });
  const groups = () => [...Array.from({ length: 50 }, () => group('')), group('tail')];
  const groupNote = ['Only the first 50 items are shown.'];

  it('shows just the row count at a full quota in either binding order and after a reduction', async () => {
    const source: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [row('a'), row('b'), ...Array.from({ length: 198 }, () => row('')), row('tail')],
    };
    for (const order of ['limit first', 'value first', 'after update']) {
      const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`);
      if (order === 'limit first') el.maxConditions = 2;
      el.value = source;
      if (order === 'after update') {
        await el.updateComplete;
        expect(notes(el)).to.deep.equal(['Only the first 2 items are shown.']);
      }
      el.maxConditions = 2;
      await el.updateComplete;
      expect(notes(el), order).to.deep.equal(['2 of 2 used']);
    }
  });

  it('shows just the group count when the final depth fills the group quota', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`);
    el.value = {
      combinator: 'and', conditions: [],
      groups: [
        { ...group('parent'), groups: [group('child')] },
        ...Array.from({ length: 48 }, (_, index) => group(String(index))),
        group(''), group('tail'),
      ],
    };
    el.maxDepth = 2;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['50 of 50 used']);
  });

  it('clears the notice for a committed empty condition list when the limit falls to zero', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="2" .fields=${FIELDS}></lr-condition-builder>`);
    el.value = { combinator: 'and', conditions: [row(''), row(''), row('a')] };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['Only the first 2 items are shown.']);
    el.maxConditions = 0;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['0 of 0 used']);
  });

  it('treats a saved value as a fresh input in another builder and when restored later', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="2" .fields=${FIELDS}></lr-condition-builder>`);
    const other = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="10" .fields=${FIELDS}></lr-condition-builder>`);
    el.value = { combinator: 'and', conditions: [row(''), row('a'), row('b')] };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['Only the first 1 items are shown.']);
    const saved = el.value;
    other.value = saved;
    await other.updateComplete;
    expect(notes(other)).to.deep.equal([]);
    el.value = { combinator: 'or', conditions: [] };
    el.value = saved;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal([]);
  });

  it('drops empty group notices on a fresh binding or a user edit that retains the group', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="2" .fields=${FIELDS}></lr-condition-builder>`);
    const other = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="2" .fields=${FIELDS}></lr-condition-builder>`);
    el.value = { combinator: 'and', conditions: [], groups: [{ ...group('parent'), groups: groups() }] };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(groupNote);
    other.value = el.value;
    await other.updateComplete;
    expect(notes(other)).to.deep.equal([]);
    el.addCondition();
    await el.updateComplete;
    expect(el.value.conditions.length).to.equal(1);
    expect(notes(el)).to.deep.equal([]);
  });

  it('clears a cut group list when its depth is removed until the source is reassigned', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="1" .fields=${FIELDS}></lr-condition-builder>`);
    const source: ConditionBuilderValue = { combinator: 'and', conditions: [], groups: groups() };
    el.value = source;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(groupNote);
    expect('groups' in el.value).to.equal(false);
    el.maxDepth = 0;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal([]);
    el.maxDepth = 1;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal([]);
    el.value = source;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(groupNote);
  });

  for (const nestedList of [false, true]) {
    it(`keeps a cut ${nestedList ? 'nested' : 'root'} group notice through a combinator change`, async () => {
      const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="2" .fields=${FIELDS}></lr-condition-builder>`);
      const input = groups();
      el.value = { combinator: 'and', conditions: [], groups: nestedList ? [{ ...group('parent'), groups: input }] : input };
      await el.updateComplete;
      expect(notes(el)).to.deep.equal(groupNote);
      input[0] = group('replacement');
      el.fixedCombinator = 'or';
      await el.updateComplete;
      const node = nestedList ? el.value.groups![0]! : el.value;
      expect(node.combinator).to.equal('or');
      expect('groups' in node).to.equal(false);
      expect(notes(el)).to.deep.equal(groupNote);
      el.maxDepth = nestedList ? 1 : 0;
      await el.updateComplete;
      expect(notes(el)).to.deep.equal([]);
    });
  }

  it('rechecks the condition prefix against the final limit in the assignment turn', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="2" .fields=${FIELDS}></lr-condition-builder>`);
    const conditions = [row(''), row(''), row('')];
    el.value = { combinator: 'and', conditions };
    conditions[2] = row('replacement');
    el.maxConditions = 10;
    await el.updateComplete;
    expect(el.value.conditions.length).to.equal(0);
    expect(notes(el)).to.deep.equal([]);
    el.value = { combinator: 'and', conditions: [row(''), row(''), row('')] };
    el.maxConditions = 2;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['Only the first 2 items are shown.']);
  });

  for (const withGroup of [false, true]) {
    it(`keeps the first committed row when lowering the limit ${withGroup ? 'with a nested row' : 'on a flat value'}`, async () => {
      const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="1" max-conditions="2"
        .fields=${FIELDS}></lr-condition-builder>`);
      el.value = {
        combinator: 'and', conditions: [row(''), row('a'), row('b')],
        ...(withGroup ? { groups: [{ ...group('g1'), conditions: [row('c')] }] } : {}),
      };
      await el.updateComplete;
      expect(el.value.conditions.map(c => c.id)).to.deep.equal(['a']);
      if (withGroup) expect(el.value.groups![0]!.conditions.map(c => c.id)).to.deep.equal(['c']);
      el.maxConditions = 1;
      await el.updateComplete;
      expect(el.value.conditions.map(c => c.id)).to.deep.equal(['a']);
      if (withGroup) expect(el.value.groups![0]!.conditions.length).to.equal(0);
    });
  }

  async function committedGroup(): Promise<LyraConditionBuilder> {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="1" max-conditions="2"
      .fields=${FIELDS}></lr-condition-builder>`);
    el.value = {
      combinator: 'or', conditions: [row(''), row(''), row('a')],
      groups: [{ id: 'g1', combinator: 'or', conditions: [row('b')] }],
    };
    await el.updateComplete;
    expect(shape(el)).to.deep.equal(['or', 0, [1]]);
    return el;
  }

  it('does not restore a committed group when depth is reduced and raised together', async () => {
    const el = await committedGroup();
    el.maxDepth = 0;
    el.maxDepth = 1;
    await el.updateComplete;
    expect('groups' in el.value).to.equal(false);
  });

  it('keeps the applied combinator when the constraint is lifted in the same turn after commit', async () => {
    const el = await committedGroup();
    el.fixedCombinator = 'and';
    el.fixedCombinator = undefined;
    await el.updateComplete;
    expect([el.value.combinator, el.value.groups![0]!.combinator]).to.deep.equal(['and', 'and']);
  });

  it('does not restore an empty group notice when depth is reduced and raised together', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="1" .fields=${FIELDS}></lr-condition-builder>`);
    el.value = { combinator: 'and', conditions: [], groups: groups() };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(groupNote);
    el.maxDepth = 0;
    el.maxDepth = 1;
    await el.updateComplete;
    expect(notes(el)).to.deep.equal([]);
  });

  it('keeps the first duplicate that is inside the final condition window', () => {
    const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    el.maxDepth = 1;
    el.value = {
      combinator: 'and', conditions: [row(''), row('a'), row('b')],
      groups: [{ ...group('g1'), conditions: [{ ...row('b'), value: 'child' }] }],
    };
    el.maxConditions = 2;
    expect(el.value.conditions.map(c => c.id)).to.deep.equal(['a']);
    expect(el.value.groups![0]!.conditions.map(c => c.value)).to.deep.equal(['child']);
  });

  it('lets a shallower sibling supply a repeated id when the final depth hides the earlier group', () => {
    const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    el.maxDepth = 2;
    el.value = {
      combinator: 'and', conditions: [], groups: [
        { ...group('outer'), groups: [{ ...group('repeated'), conditions: [row('b')] }] },
        { ...group('repeated'), conditions: [{ ...row('b'), value: 'sibling' }] },
      ],
    };
    el.maxDepth = 1;
    expect(el.value.groups?.map(g => g.id)).to.deep.equal(['outer', 'repeated']);
    expect(el.value.groups![1]!.conditions.map(c => c.value)).to.deep.equal(['sibling']);
  });

  it('does not count the conditions of a shadowed group when checking a new row limit', () => {
    const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    el.maxDepth = 2;
    el.maxConditions = 5;
    el.value = {
      combinator: 'and', conditions: [], groups: [
        { ...group('outer'), groups: [{ ...group('repeated'), conditions: [row('kept')] }] },
        { ...group('repeated'), conditions: [row('shadowed')] },
      ],
    };
    const read = el.value;
    el.maxConditions = 1;
    expect(el.value === read).to.equal(true);
    el.maxDepth = 1;
    expect(el.value.groups![1]!.conditions.map(c => c.id)).to.deep.equal(['shadowed']);
  });

  for (const limit of ['conditions', 'groups'] as const) {
    it(`does not let a hidden subtree use the ${limit} budget of a visible sibling`, () => {
      const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
      el.maxDepth = 1;
      const nested = limit === 'conditions'
        ? [{ ...group('nested'), conditions: Array.from({ length: 200 }, (_, i) => row(String(i))) }]
        : Array.from({ length: 49 }, (_, i) => group(String(i)));
      el.value = {
        combinator: 'and', conditions: [], groups: [
          { ...group('outer'), groups: nested },
          { ...group('sibling'), conditions: [row('kept')] },
        ],
      };
      expect(el.value.groups?.[1]?.conditions[0]?.id).to.equal('kept');
      el.fixedCombinator = 'or';
      expect(el.value.groups?.[1]?.conditions[0]?.id).to.equal('kept');
      el.fixedCombinator = undefined;
      expect(el.value.groups?.[1]?.conditions[0]?.id).to.equal('kept');
    });
  }

  it('keeps the last fitting condition when a repeated id crosses a group boundary', () => {
    const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    el.maxDepth = 1;
    el.value = {
      combinator: 'and', conditions: Array.from({ length: 199 }, (_, i) => row(String(i))),
      groups: [{ ...group('g1'), conditions: [row('0'), row('last')] }],
    };
    expect(el.value.groups![0]!.conditions.map(c => c.id)).to.deep.equal(['last']);
    el.fixedCombinator = 'or';
    expect(el.value.groups![0]!.conditions.map(c => c.id)).to.deep.equal(['last']);
  });

  it('keeps an early position in a later group when shortening two sparse prefixes', () => {
    const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    el.maxDepth = 1;
    const sparse = (prefix: string) => Array.from({ length: 200 }, (_, i) => row(i < 100 ? '' : prefix + i));
    el.value = {
      combinator: 'and', conditions: sparse('root'),
      groups: [
        { ...group('g1'), conditions: sparse('first') },
        { ...group('g2'), conditions: [row('kept')] },
      ],
    };
    el.maxConditions = 1;
    expect(el.value.groups![1]!.conditions.map(c => c.id)).to.deep.equal(['kept']);
  });

  it('does not count rejected positions from separate lists as retained conditions', () => {
    const el = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    el.maxDepth = 1;
    el.maxConditions = 5;
    el.value = {
      combinator: 'and', conditions: [row(''), row('a')],
      groups: [{ ...group('g1'), conditions: [row(''), row('b')] }],
    };
    const read = el.value;
    el.maxConditions = 3;
    expect(el.value === read).to.equal(true);
  });

  it('keeps flat value identity when depth changes after a blank id in the assignment turn', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="10" .fields=${FIELDS}></lr-condition-builder>`);
    el.value = { combinator: 'and', conditions: [row(''), row('a')] };
    const read = el.value;
    el.maxDepth = 3;
    expect(el.value === read).to.equal(true);
  });

  it('keeps flat value identity when depth changes after a cut selection was committed', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`);
    const value = Array.from({ length: 501 }, (_, i) => String(i));
    el.value = { combinator: 'and', conditions: [{ id: 'a', field: 'name', operator: 'in', value }] };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['Only the first 500 items are shown.']);
    const read = el.value;
    el.maxDepth = 3;
    await el.updateComplete;
    expect(el.value === read).to.equal(true);
  });
});
