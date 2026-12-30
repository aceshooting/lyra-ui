import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-condition-builder.js';
import type { LyraConditionBuilder, ConditionBuilderValue } from '../../lr-condition-builder.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { FIELDS, setAndDispatch } from '../../../../test/condition-builder-fixtures.js';

const CHILD_EVENTS = ['input', 'change', 'lr-input', 'lr-change', 'lr-activate', 'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-clear', 'lr-filter', 'lr-invalid'];

async function everyKindBuilder(): Promise<{ el: LyraConditionBuilder; leaked: string[] }> {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder data-lr-theme-scope
    style="--lr-transition-fast:0ms"
    .fields=${[
      { name: 'name', type: 'string' }, { name: 'age', type: 'number' }, { name: 'active', type: 'boolean' },
      { name: 'on', type: 'date' }, { name: 'status', type: 'enum', options: [{ value: 'open' }, { value: 'closed' }] },
    ]}
    .value=${{ combinator: 'and', conditions: [
      { id: 'string', field: 'name', operator: 'eq', value: '' }, { id: 'number', field: 'age', operator: 'eq' },
      { id: 'date', field: 'on', operator: 'eq', value: '' }, { id: 'multi', field: 'status', operator: 'in', value: [] },
      { id: 'boolean', field: 'active', operator: 'eq', value: true }, { id: 'enum', field: 'status', operator: 'eq', value: 'open' },
    ] }}
  ></lr-condition-builder>`);
  const leaked: string[] = [];
  for (const type of CHILD_EVENTS) {
    el.addEventListener(type, (event) => { if (event.composedPath()[0] !== el) leaked.push(type); });
  }
  return { el, leaked };
}

const valueControl = (el: LyraConditionBuilder, id: string) =>
  el.shadowRoot!.querySelector<HTMLElement>(`[data-id="${id}"] [part="value"]`)!;

for (const [id, typed, expected] of [['string', '1', '1'], ['number', '1', 1], ['date', '1', ''], ['multi', 'c', undefined]] as const) {
  it(`contains every child event while typing in the ${id} value control`, async () => {
    const { el, leaked } = await everyKindBuilder();
    await focusByKeyboard(valueControl(el, id).shadowRoot!.querySelector('input')!);
    await sendKeys({ type: typed });
    await sendKeys({ press: id === 'multi' ? 'ArrowDown' : 'Tab' });
    if (id === 'multi') await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(leaked).to.deep.equal([]);
    if (expected !== undefined) expect(el.value.conditions.find((c) => c.id === id)!.value).to.equal(expected);
  });
}

for (const [id, expected] of [['combinator', 'or'], ['boolean', false], ['enum', 'closed']] as const) {
  it(`contains every child event for a real ${id} select choice`, async () => {
    const { el, leaked } = await everyKindBuilder();
    const select = (id === 'combinator'
      ? el.shadowRoot!.querySelector('[part="combinator"]')
      : valueControl(el, id)) as LyraSelect;
    const trigger = select.shadowRoot!.querySelector<HTMLButtonElement>('[role="combobox"]')!;
    const shown = oneEvent(select, 'lr-after-show');
    await focusByKeyboard(trigger);
    trigger.click();
    await shown;
    await sendKeys({ press: 'End' });
    const hidden = oneEvent(select, 'lr-after-hide');
    await sendKeys({ press: 'Enter' });
    await hidden;
    await el.updateComplete;
    expect(leaked).to.deep.equal([]);
    expect(id === 'combinator' ? el.value.combinator : el.value.conditions.find((c) => c.id === id)!.value).to.equal(expected);
  });
}

for (const part of ['field-select', 'operator-select']) {
  it(`contains every child select alias for one real ${part} choice`, async () => {
    const initial: ConditionBuilderValue = {
      combinator: 'and', conditions: [{ id: 'c1', field: 'name', operator: 'eq', value: 'Ada' }],
    };
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder data-lr-theme-scope
      style="--lr-transition-fast:0ms"
      .fields=${[{ name: 'name', type: 'string' }, { name: 'age', type: 'number' }]}
      .value=${initial}
    ></lr-condition-builder>`);
    const events: Array<{ type: string; hostOwned: boolean; detail: unknown }> = [];
    for (const type of ['input', 'change', 'lr-input', 'lr-change', 'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
      el.addEventListener(type, (event) => events.push({
        type, hostOwned: event.composedPath()[0] === el, detail: (event as CustomEvent).detail,
      }));
    }
    const select = el.shadowRoot!.querySelector<LyraSelect>(`[part="${part}"]`)!;
    const trigger = select.shadowRoot!.querySelector<HTMLButtonElement>('[role="combobox"]')!;
    const shown = oneEvent(select, 'lr-after-show');
    trigger.focus();
    trigger.click();
    await shown;
    await sendKeys({ press: 'End' });
    const hidden = oneEvent(select, 'lr-after-hide');
    await sendKeys({ press: 'Enter' });
    await hidden;
    await el.updateComplete;

    expect(events.map((event) => event.type)).to.deep.equal(['lr-input']);
    expect(events[0]!.hostOwned).to.equal(true);
    expect(events[0]!.detail).to.deep.equal({ value: el.value });
    expect(Object.isFrozen(events[0]!.detail)).to.equal(true);
    expect(el.value.conditions[0]![part === 'field-select' ? 'field' : 'operator']).to.equal(
      part === 'field-select' ? 'age' : 'isNotEmpty',
    );
    el.value = initial;
    await el.updateComplete;
    expect(events.length, 'programmatic assignments stay silent').to.equal(1);
  });
}

it('treats re-assigning the same fields or value object as no change', async () => {
  const fields = [{ name: 'name', type: 'string' as const }];
  const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'name', operator: 'eq', value: 'Ada' }] };
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>`);
  el.fields = fields;
  el.value = value;
  el.value = el.value;
  expect(el.isUpdatePending).to.equal(false);
});

it('keeps the focused control on its own condition when the host drops an earlier row', async () => {
  const fields = [{ name: 'name', type: 'string' as const }];
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${fields} .value=${{ combinator: 'and', conditions: [
    { id: 'a', field: 'name', operator: 'eq', value: '' }, { id: 'b', field: 'name', operator: 'eq', value: 'keep' },
  ] }}></lr-condition-builder>`);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[data-id="b"] [part="value"]')!;
  await focusByKeyboard(control.shadowRoot!.querySelector('input')!);
  el.value = { combinator: 'and', conditions: [el.value.conditions[1]!] };
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === control && control.isConnected).to.equal(true);
});

it('contains the owned pickers\' request and overflow events', async () => {
  const { el } = await everyKindBuilder();
  const leaked: string[] = [];
  const names = ['lr-change-request', 'lr-create', 'lr-retry-request', 'lr-source-error', 'lr-overflow-toggle'];
  for (const name of names) el.addEventListener(name, () => leaked.push(name));
  const inner = valueControl(el, 'enum');
  for (const name of names) inner.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, cancelable: true }));
  expect(leaked).to.deep.equal([]);
});

const NAME_FIELD = [{ name: 'name', label: 'Name', type: 'string' as const }];
const rows = (...conditions: ConditionBuilderValue['conditions']): ConditionBuilderValue => ({ combinator: 'and', conditions });

for (const operator of ['', 'isEmpty'] as const) {
  it(`shows an arity issue for operator "${operator}" with a stale value on the operator control`, async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .strings=${{ queryBuilderConditionInvalid: 'INVALID {index}' }}
      .fields=${NAME_FIELD} .value=${rows({ id: 'row', field: 'name', operator, value: 'stale' })}></lr-condition-builder>`);
    expect(el.validationIssues.map(issue => issue.code)).to.deep.equal(['operator-arity']);
    expect(el.shadowRoot!.querySelector('[part="operator-select"]')!.getAttribute('error-text')).to.equal('INVALID 1');
  });
}

it('leaves the number control blank for a non-finite controlled number', async () => {
  const shown: string[] = [];
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${[{ name: 'age', type: 'number' }]}
      .value=${rows({ id: 'n', field: 'age', operator: 'eq', value })}></lr-condition-builder>`);
    const control = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="value"]')!;
    await control.updateComplete;
    shown.push(control.shadowRoot!.querySelector('input')!.value);
    expect(el.validationIssues.map(issue => issue.code)).to.deep.equal(['value-type']);
  }
  expect(shown).to.deep.equal(['', '', '']);
});

it('returns one stable updateComplete promise while idle', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${NAME_FIELD}
    .value=${rows({ id: 'a', field: 'name', operator: 'eq', value: 'x' })}></lr-condition-builder>`);
  await el.updateComplete;
  expect(el.updateComplete === el.updateComplete).to.equal(true);
});

it('moves keyboard focus into the appended row when Add reaches the condition limit', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="2" .fields=${NAME_FIELD}
    .value=${rows({ id: 'a', field: 'name', operator: '' })}></lr-condition-builder>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="add-button"]')!);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => el.value.conditions.length === 2);
  const added = el.value.conditions[1]!.id;
  await waitUntil(() => {
    const active = el.shadowRoot!.activeElement;
    return active?.getAttribute('part') === 'field-select' && active.closest('[part="condition"]')?.getAttribute('data-id') === added;
  }, 'focus did not move into the appended row');
});

it('keeps focus in the builder when the focused combinator unmounts', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${NAME_FIELD}
    .value=${rows({ id: 'a', field: 'name', operator: '' }, { id: 'b', field: 'name', operator: '' })}></lr-condition-builder>`);
  const combinator = el.shadowRoot!.querySelector<LyraSelect>('[part="combinator"]')!;
  await focusByKeyboard(combinator.shadowRoot!.querySelector<HTMLElement>('[role="combobox"]')!);
  el.value = rows({ id: 'a', field: 'name', operator: '' });
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'field-select', 'focus left the builder');
});

it('renders the condition-limit notice as a quiet note part and announces reaching the limit once', async () => {
  const mounted = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="1"
    .strings=${{ contextMeterUsedOfTotal: 'MOUNTED {used}/{total}' }} .fields=${NAME_FIELD}
    .value=${rows({ id: 'a', field: 'name', operator: '' })}></lr-condition-builder>`);
  const note = mounted.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
  expect([note.getAttribute('role'), note.textContent]).to.deep.equal(['note', 'MOUNTED 1/1']);
  const probe = document.createElement('span');
  probe.style.color = 'var(--lr-color-text-quiet)';
  mounted.shadowRoot!.append(probe);
  const quiet = getComputedStyle(probe).color;
  probe.remove();
  expect([getComputedStyle(note).marginBlockStart, getComputedStyle(note).color]).to.deep.equal(['0px', quiet]);

  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-conditions="2"
    .strings=${{ contextMeterUsedOfTotal: 'QUOTA {used}/{total}' }} .fields=${NAME_FIELD}
    .value=${rows({ id: 'a', field: 'name', operator: '' })}></lr-condition-builder>`);
  el.addCondition();
  await el.updateComplete;
  await waitUntil(() => sinkTexts().includes('QUOTA 2/2'), 'the limit was never announced');
  el.disabled = true;
  await el.updateComplete;
  expect([sinkTexts().filter(text => text === 'QUOTA 2/2').length, sinkTexts().some(text => text.startsWith('MOUNTED'))])
    .to.deep.equal([1, false]);
});

it('names the built-in limits of 200 conditions and 50 groups', async () => {
  const conditions = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `c${index}`, field: 'name', operator: 'eq' as const }));
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="1" .fields=${NAME_FIELD} .value=${rows(...conditions(199))}></lr-condition-builder>`);
  const note = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent ?? null;
  expect(note()).to.equal(null);
  el.value = rows(...conditions(200));
  await el.updateComplete;
  expect(note()).to.equal('200 of 200 used');
  const groups = Array.from({ length: 50 }, (_, index) => ({ id: `g${index}`, combinator: 'and' as const, conditions: [] }));
  el.value = { ...rows(...conditions(1)), groups } as typeof el.value;
  await el.updateComplete;
  expect(note()).to.equal('50 of 50 used');
});

it('falls back to field-select when removing a focused row leaves add-button disabled', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${NAME_FIELD}
    .value=${rows({ id: 'a', field: 'name', operator: 'eq', value: 'x' }, { id: 'b', field: 'name', operator: 'eq', value: 'y' })}></lr-condition-builder>`);
  el.addEventListener('lr-remove-condition', () => { el.maxConditions = 1; }, { once: true });
  const removeButtons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="remove-button"]');
  await focusByKeyboard(removeButtons[1]!);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => el.value.conditions.length === 1);
  await el.updateComplete;
  const addButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;
  expect(addButton.disabled).to.equal(true);
  await waitUntil(
    () => el.shadowRoot!.activeElement?.getAttribute('part') === 'field-select',
    'focus should fall back to field-select when add-button is disabled',
  );
});

describe('lr-condition-builder nested group edits', () => {
  const nested = (): ConditionBuilderValue => ({
    combinator: 'and',
    conditions: [],
    groups: [{
      id: 'outer',
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'eq', value: 'a' }],
      groups: [
        { id: 'inner', combinator: 'or', conditions: [{ id: 'c2', field: 'age', operator: 'eq', value: 1 }] },
        { id: 'hollow', combinator: 'or', conditions: [] },
      ],
    }],
  });

  async function builder(): Promise<LyraConditionBuilder> {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder max-depth="3" .fields=${FIELDS}></lr-condition-builder>`);
    el.value = nested();
    await el.updateComplete;
    return el;
  }

  const groupPart = (el: LyraConditionBuilder, id: string, part: string): HTMLElement =>
    Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>(`[data-group-id="${id}"] [part="${part}"]`))
      .filter((node) => node.closest('[part="group"]')!.getAttribute('data-group-id') === id)[0]!;

  it('changes one nested combinator and refuses unknown or too-deep targets', async () => {
    const el = await builder();
    setAndDispatch(groupPart(el, 'inner', 'combinator'), 'value', 'and', 'change');
    await el.updateComplete;
    expect(el.value.groups![0]!.groups![0]!.combinator).to.equal('and');
    const before = JSON.stringify(el.value);
    el.addCondition('missing');
    el.addGroup('missing');
    el.removeGroup('missing');
    el.maxDepth = 2;
    el.addGroup('inner');
    expect(JSON.stringify(el.value)).to.equal(before);
  });

  it('moves focus to the parent group add button after removing a focused nested group', async () => {
    const el = await builder();
    const remove = groupPart(el, 'inner', 'remove-group-button');
    await focusByKeyboard(remove);
    el.removeGroup('inner');
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement?.closest('[part="group"]')?.getAttribute('data-group-id') === 'outer');
  });

  it('hides nested combinators under fixedCombinator and keeps empty groups described', async () => {
    const el = await builder();
    el.fixedCombinator = 'and';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="combinator"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelectorAll('[data-group-id="hollow"] [part="empty"]')).to.have.lengthOf(1);
  });

  it('announces nothing when a listener replaces the tree during a group change', async () => {
    const el = await builder();
    const restore = (): void => { el.value = nested(); };
    el.addEventListener('lr-input', restore);
    el.addGroup();
    el.removeGroup('inner');
    el.removeEventListener('lr-input', restore);
    expect(el.value.groups![0]!.groups).to.have.lengthOf(2);
    expect(el.value.groups).to.have.lengthOf(1);
  });
});

it('tells about cut fields and options whatever the entries after them look like', async () => {
  const many = (count: number, value: string) => Array.from({ length: count }, (_, index) => ({ value: value && `${value}${index}` }));
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${[
    { name: 'full', type: 'enum', options: many(501, 'o') },
    { name: 'blank', type: 'enum', options: many(501, '') },
  ]}></lr-condition-builder>`);
  const note = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent ?? null;
  expect(note()).to.equal('Only the first 500 items are shown.');
  el.fields = Array.from({ length: 201 }, () => ({ name: '', type: 'string' as const }));
  await el.updateComplete;
  expect([el.shadowRoot!.querySelector('[part="empty"]') !== null, note()]).to.deep.equal([true, 'Only the first 200 items are shown.']);
});
