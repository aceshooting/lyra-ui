import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../../translations/de/data.js';
import '../../../translations/de/forms.js';
import '../../../translations/de/shared.js';
import '../../lr-condition-builder.js';
import type { LyraConditionBuilder, ConditionBuilderField, ConditionBuilderValue } from '../../lr-condition-builder.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import type { LyraDateInput } from '../../forms/date-picker/date-input.class.js';
import { FIELDS, setAndDispatch } from '../../../../test/condition-builder-fixtures.js';

describe('explicitly empty host aria-label', () => {
  it('keeps the semantic group explicitly unnamed instead of substituting the localized fallback', async () => {
    const explicit = (await fixture(
      html`<lr-condition-builder aria-label=""></lr-condition-builder>`,
    )) as LyraConditionBuilder;
    await explicit.updateComplete;
    const base = explicit.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(true);
    expect(base.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(
      html`<lr-condition-builder></lr-condition-builder>`,
    )) as LyraConditionBuilder;
    await omitted.updateComplete;
    expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Query builder');
  });
});

describe('lr-condition-builder contains the composed controls\' lr-activate', () => {
  it('swallows lr-activate from its inner lr-select, like every other child event', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    el.addCondition();
    el.addCondition();
    await el.updateComplete;
    const combinator = el.shadowRoot!.querySelector('[part="combinator"]') as HTMLElement | null;
    expect(combinator?.localName, 'the combinator is the composed select').to.equal('lr-select');
    let escaped = 0;
    const listener = (): void => {
      escaped++;
    };
    document.addEventListener('lr-activate', listener);
    try {
      combinator!.dispatchEvent(
        new CustomEvent('lr-activate', { bubbles: true, composed: true, detail: { value: 'and' } }),
      );
    } finally {
      document.removeEventListener('lr-activate', listener);
    }
    expect(escaped, "this component owns its own event surface; the child's raw event never escapes").to.equal(0);
  });
  it('preserves an event raised by consumer content in a slot', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}>
      <button slot="hint">Help</button>
    </lr-condition-builder>`)) as LyraConditionBuilder;
    const button = el.querySelector('button')!;
    let observed = 0;
    el.addEventListener('lr-activate', (event) => {
      if (event.target === button) observed += 1;
    });
    button.dispatchEvent(new CustomEvent('lr-activate', { bubbles: true, composed: true }));
    expect(observed).to.equal(1);
  });
});

for (const example of [
  { name: 'missing field', condition: { id: 'invalid', field: 'retired', operator: 'eq', value: 'x' }, part: 'field-select', code: 'field-unavailable' },
  { name: 'invalid scalar type', condition: { id: 'invalid', field: 'active', operator: 'eq', value: 'not a boolean' }, part: 'value', code: 'value-type' },
  { name: 'unary operator with a stale value', condition: { id: 'invalid', field: 'name', operator: 'isEmpty', value: 'stale' }, part: 'operator-select', code: 'operator-arity' },
  { name: 'unchosen operator with a stale value', condition: { id: 'invalid', field: 'name', operator: '', value: 'stale' }, part: 'operator-select', code: 'operator-arity' },
]) {
  it(`reports ${example.name} on its actionable recovery control without rewriting the caller model`, async () => {
    const model = { combinator: 'and', conditions: [example.condition] };
    const root = await fixture<HTMLDivElement>(html`<div><button>Apply</button><lr-condition-builder .fields=${FIELDS} .value=${model}></lr-condition-builder></div>`);
    const el = root.querySelector<LyraConditionBuilder>('lr-condition-builder')!;
    await el.updateComplete;
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('button')!);
    expect(el.validationIssues).to.deep.equal([{ conditionId: 'invalid', code: example.code }]);
    expect(el.reportValidity()).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal(example.part);
    expect(el.value).to.deep.equal(model);
    el.value = { combinator: 'and', conditions: [{ id: 'invalid', field: 'active', operator: 'eq', value: true }] };
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    expect(el.reportValidity()).to.equal(true);
  });
}

it('normalizes an unknown public operator to the empty choice and accepts a later supported operator', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`);
  const caller = { combinator: 'and', conditions: [{ id: 'row', field: 'name', operator: 'future-operator', value: 'kept' }] };
  Reflect.set(el, 'value', caller);
  await el.updateComplete;
  expect(el.value.conditions[0]?.operator).to.equal('');
  expect(el.value.conditions[0]?.value).to.equal('kept');
  expect(caller.conditions[0]!.operator).to.equal('future-operator');
  expect(el.checkValidity()).to.equal(false);
  el.value = { combinator: 'and', conditions: [{ id: 'row', field: 'name', operator: 'eq', value: 'kept' }] };
  await el.updateComplete;
  expect(el.value.conditions[0]?.operator).to.equal('eq');
  expect(el.checkValidity()).to.equal(true);
});

describe('.strings overrides (every localize() key)', () => {
  // Every key <lr-condition-builder> passes to this.localize() gets a distinctive marker, and each
  // marker is proven to reach the rendered DOM (text, attribute or the announcement sink), so a
  // hard-wired or concatenated string cannot ship green.
  const PLAIN_KEYS = [
    'queryBuilderLabel', 'queryBuilderNoFields', 'queryBuilderEmpty', 'queryBuilderAddCondition',
    'queryBuilderCombinatorLabel', 'queryBuilderCombinatorAnd', 'queryBuilderCombinatorOr',
    'queryBuilderFieldLabel', 'queryBuilderFieldPlaceholder', 'queryBuilderOperatorLabel',
    'queryBuilderOperatorPlaceholder', 'queryBuilderValueLabel', 'queryBuilderValuePlaceholder',
    'queryBuilderBooleanTrue', 'queryBuilderBooleanFalse',
    'queryBuilderOperatorEquals', 'queryBuilderOperatorNotEquals', 'queryBuilderOperatorContains',
    'queryBuilderOperatorStartsWith', 'queryBuilderOperatorEndsWith', 'queryBuilderOperatorIsEmpty',
    'queryBuilderOperatorIsNotEmpty', 'queryBuilderOperatorGreaterThan',
    'queryBuilderOperatorGreaterThanOrEqual', 'queryBuilderOperatorLessThan',
    'queryBuilderOperatorLessThanOrEqual', 'queryBuilderOperatorAfter', 'queryBuilderOperatorOnOrAfter',
    'queryBuilderOperatorBefore', 'queryBuilderOperatorOnOrBefore', 'queryBuilderOperatorIn',
    'queryBuilderOperatorNotIn',
  ] as const;
  const STRINGS: Record<string, string> = {
    ...Object.fromEntries(PLAIN_KEYS.map((key) => [key, `<${key}>`])),
    queryBuilderRowControlName: 'ROW[{name}|{index}]',
    queryBuilderRemoveCondition: 'REMOVE[{index}]',
    queryBuilderConditionInvalid: 'INVALID[{index}]',
    queryBuilderConditionAdded: 'ADDED[{index}]',
    queryBuilderConditionRemoved: 'REMOVED[{count}]',
  };

  /** Rendered text plus every attribute value in the shadow root, as one string. */
  function surface(el: LyraConditionBuilder): string {
    const root = el.shadowRoot!;
    const attributes = Array.from(root.querySelectorAll('*')).flatMap((node) =>
      Array.from(node.attributes, (attribute) => attribute.value));
    return [root.textContent ?? '', ...attributes].join('\n');
  }

  it('routes the empty-state, no-field and group labels', async () => {
    const bare = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .strings=${STRINGS}></lr-condition-builder>`);
    expect(bare.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('<queryBuilderLabel>');
    expect(bare.shadowRoot!.querySelector('[part="empty"]')!.textContent!.trim()).to.equal('<queryBuilderNoFields>');
    const empty = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS} .strings=${STRINGS}></lr-condition-builder>`);
    expect(empty.shadowRoot!.querySelector('[part="empty"]')!.textContent!.trim()).to.equal('<queryBuilderEmpty>');
  });

  it('routes every row, operator, value, combinator and validation key into the rendered rows', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 's', field: 'name', operator: 'eq', value: 'x' },
        { id: 'n', field: 'age', operator: 'gt', value: 5 },
        { id: 'd', field: 'createdAt', operator: 'gt', value: '2024-01-01' },
        { id: 'e', field: 'status', operator: 'in', value: ['open'] },
        { id: 'b', field: 'active', operator: 'eq', value: 'not a boolean' as unknown as boolean },
      ],
    };
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS} .value=${value} .strings=${STRINGS}></lr-condition-builder>`);
    await el.updateComplete;
    const text = surface(el);
    const missing = PLAIN_KEYS.filter((key) => key !== 'queryBuilderNoFields' && key !== 'queryBuilderEmpty' && !text.includes(`<${key}>`));
    expect(missing).to.deep.equal([]);
    const first = el.shadowRoot!.querySelector('[part="condition"]')!;
    expect(first.querySelector('[part="field-select"]')!.getAttribute('aria-label')).to.equal('ROW[<queryBuilderFieldLabel>|1]');
    expect(first.querySelector('[part="operator-select"]')!.getAttribute('aria-label')).to.equal('ROW[<queryBuilderOperatorLabel>|1]');
    expect(first.querySelector('[part="value"]')!.getAttribute('aria-label')).to.equal('ROW[<queryBuilderValueLabel>|1]');
    expect(first.querySelector('[part="remove-button"]')!.getAttribute('aria-label')).to.equal('REMOVE[1]');
    const boolean = el.shadowRoot!.querySelector('[part="condition"][data-id="b"] [part="value"]')!;
    expect(boolean.getAttribute('error-text')).to.equal('INVALID[5]');
  });

  it('routes the added and removed announcements with their {index}/{count} values', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS} .strings=${STRINGS}></lr-condition-builder>`);
    (el.shadowRoot!.querySelector('[part="add-button"]') as HTMLElement).click();
    await waitUntil(() => sinkTexts().includes('ADDED[1]'), 'add announcement never reached the sink');
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement).click();
    await waitUntil(() => sinkTexts().includes('REMOVED[0]'), 'remove announcement never reached the sink');
  });
});

it('keeps fixed combinators and row quotas across controlled writes and user edits', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder fixed-combinator="and" max-conditions="2"
    .fields=${FIELDS}></lr-condition-builder>`);
  el.value = { combinator: 'or', conditions: ['one', 'two', 'three'].map(id =>
    ({ id, field: 'name', operator: 'eq', value: 'sample' })) };
  await el.updateComplete;
  expect(el.value.combinator).to.equal('and');
  expect(el.value.conditions.map(row => row.id)).to.deep.equal(['one', 'two']);
  expect(el.shadowRoot!.querySelector('[part="combinator"]') === null).to.equal(true);
  const add = el.shadowRoot!.querySelector<HTMLElement & { disabled: boolean }>('[part="add-button"]')!;
  expect(add.disabled).to.equal(true);
  el.addCondition();
  expect(el.value.conditions.length).to.equal(2);
  el.removeCondition('one');
  await el.updateComplete;
  expect(add.disabled).to.equal(false);
  el.addCondition();
  expect(el.value.conditions.length).to.equal(2);
  el.fixedCombinator = 'or';
  expect(el.value.combinator).to.equal('or');
  el.removeAttribute('fixed-combinator');
  el.removeAttribute('max-conditions');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="combinator"]') !== null).to.equal(true);
  expect(add.disabled).to.equal(false);
});

it('immediately trims existing rows when the host lowers the quota, without reporting a user change', async () => {
  const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder .fields=${FIELDS}
    .value=${{
      combinator: 'or',
      conditions: ['one', 'two', 'three'].map(id => ({ id, field: 'name', operator: 'eq', value: id })),
    }}></lr-condition-builder>`);
  const changes: string[] = [];
  el.addEventListener('lr-change', event => changes.push(event.type));
  el.maxConditions = 1;
  expect(el.value.conditions.map(row => row.id)).to.deep.equal(['one']);
  expect(el.value.combinator).to.equal('or');
  await el.updateComplete;
  expect([...el.shadowRoot!.querySelectorAll('[part="condition"]')].map(row => row.getAttribute('data-id')))
    .to.deep.equal(['one']);
  el.maxConditions = 0;
  await el.updateComplete;
  expect(el.value.conditions.length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="condition"]').length).to.equal(0);
  expect(changes).to.deep.equal([]);
});

it('preserves a focused localized decimal draft in a numeric value control', async () => {
  const el = await fixture<LyraConditionBuilder>(html`
    <lr-condition-builder
      locale="de-DE"
      .fields=${[{ name: 'amount', label: 'Amount', type: 'number' }]}
      .value=${{ combinator: 'and', conditions: [{ id: 'c1', field: 'amount', operator: 'eq', value: undefined }] }}
    ></lr-condition-builder>
  `);
  await el.updateComplete;
  const numInput = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean>; value: string }>('[part="value"]');
  expect(numInput?.localName).to.equal('lr-number-input');
  await numInput!.updateComplete;
  const inner = numInput!.shadowRoot!.querySelector<HTMLInputElement>('input')!;
  inner.focus();
  inner.value = '1,50';
  inner.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  await numInput!.updateComplete;
  expect(inner.value).to.equal('1,50');
  expect(el.value.conditions[0]?.value).to.equal(1.5);
});

describe('lr-condition-builder descriptor safety, live revert, constraints, and focus handoff', () => {
  it('normalizes fields, operators, options, conditions, and array values without running index getters, slice/species, proxies, or prototype holes', async () => {
    let traps = 0;
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder></lr-condition-builder>`);

    const operatorsWithGetter: unknown[] = ['eq'];
    Object.defineProperty(operatorsWithGetter, 1, {
      enumerable: true,
      get() {
        traps += 1;
        return 'neq';
      },
    });
    Object.defineProperty(operatorsWithGetter, 'slice', {
      value: () => {
        traps += 1;
        return ['eq', 'neq'];
      },
    });

    const optionsWithGetter: unknown[] = [{ value: 'open', label: 'Open' }];
    Object.defineProperty(optionsWithGetter, 1, {
      enumerable: true,
      get() {
        traps += 1;
        return { value: 'closed', label: 'Closed' };
      },
    });

    const fieldsWithGetter: unknown[] = [
      { name: 'status', type: 'enum', operators: operatorsWithGetter, options: optionsWithGetter },
    ];
    Object.defineProperty(fieldsWithGetter, 1, {
      enumerable: true,
      get() {
        traps += 1;
        return { name: 'hidden', type: 'string' };
      },
    });
    Object.defineProperty(fieldsWithGetter, 'slice', {
      value: () => {
        traps += 1;
        return [];
      },
    });

    el.fields = fieldsWithGetter as unknown as ConditionBuilderField[];
    await el.updateComplete;
    expect(el.fields.map((f) => f.name)).to.deep.equal(['status']);
    expect(el.fields[0]!.operators).to.deep.equal(['eq']);
    expect(el.fields[0]!.options).to.deep.equal([{ value: 'open', label: 'Open' }]);

    const throwingProxy = new Proxy([], {
      get() { throw new Error('proxy get trap'); },
      getOwnPropertyDescriptor() { throw new Error('proxy descriptor trap'); },
    });
    el.fields = throwingProxy as unknown as ConditionBuilderField[];
    el.value = { combinator: 'and', conditions: throwingProxy as unknown as ConditionBuilderValue['conditions'] };
    await el.updateComplete;
    expect(el.fields).to.deep.equal([]);
    expect(el.value.conditions).to.deep.equal([]);

    const multiValue: unknown[] = ['open'];
    Object.defineProperty(multiValue, 1, {
      enumerable: true,
      get() {
        traps += 1;
        return 'closed';
      },
    });
    const sparseConditions = new Array<unknown>(2);
    sparseConditions[1] = { id: 'c1', field: 'status', operator: 'in', value: multiValue };
    Object.defineProperty(sparseConditions, 'slice', {
      value: () => {
        traps += 1;
        return [];
      },
    });

    const previousHole = Object.getOwnPropertyDescriptor(Array.prototype, 0);
    Object.defineProperty(Array.prototype, 0, {
      configurable: true,
      writable: true,
      value: { id: 'inherited', field: 'status', operator: 'eq', value: 'open' },
    });
    // Normalization runs synchronously in the setter; restore the prototype before yielding so no
    // unrelated code (renderer, runner) ever observes the polluted index.
    el.fields = FIELDS;
    try {
      el.value = { combinator: 'and', conditions: sparseConditions as unknown as ConditionBuilderValue['conditions'] };
    } finally {
      if (previousHole) Object.defineProperty(Array.prototype, 0, previousHole);
      else Reflect.deleteProperty(Array.prototype, 0);
    }
    await el.updateComplete;
    expect(el.value.conditions).to.deep.equal([{ id: 'c1', field: 'status', operator: 'in', value: ['open'] }]);

    expect(traps).to.equal(0);
  });

  it('keeps the replacement snapshot when a proxy reentrantly replaces fields or value', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder></lr-condition-builder>`);
    const replacementFields: ConditionBuilderField[] = [{ name: 'fresh', type: 'string' }];
    const reentrantFields = new Proxy<ConditionBuilderField[]>([{ name: 'stale', type: 'string' }], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.fields = replacementFields;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.fields = reentrantFields;
    await el.updateComplete;
    expect(el.fields.map((f) => f.name)).to.deep.equal(['fresh']);

    const replacementValue: ConditionBuilderValue = {
      combinator: 'or',
      conditions: [{ id: 'fresh-row', field: 'fresh', operator: 'eq', value: 'yes' }],
    };
    const reentrantConditions = new Proxy<ConditionBuilderValue['conditions']>(
      [{ id: 'stale-row', field: 'fresh', operator: 'eq', value: 'no' }],
      {
        getOwnPropertyDescriptor(target, key) {
          if (key === '0') el.value = replacementValue;
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      },
    );
    el.value = { combinator: 'and', conditions: reentrantConditions };
    await el.updateComplete;
    expect(el.value).to.deep.equal(replacementValue);
  });

  it('syncs all primitive child controls back when an lr-input listener synchronously reverts value', async () => {
    const initial: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'str', field: 'name', operator: 'eq', value: 'Ada' },
        { id: 'bool', field: 'active', operator: 'eq', value: true },
        { id: 'enum', field: 'status', operator: 'eq', value: 'open' },
        { id: 'date', field: 'createdAt', operator: 'eq', value: '2025-01-01' },
      ],
    };
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder .fields=${FIELDS} .value=${initial}></lr-condition-builder>
    `);
    await el.updateComplete;

    el.addEventListener('lr-input', () => {
      el.value = initial;
    });

    const combinator = el.shadowRoot!.querySelector<LyraSelect>('[part="combinator"]')!;
    setAndDispatch(combinator, 'value', 'or', 'change');
    await el.updateComplete;
    expect(combinator.value).to.equal('and');

    const strRow = el.shadowRoot!.querySelector<HTMLElement>('[part="condition"][data-id="str"]')!;
    const fieldSelect = strRow.querySelector<LyraSelect>('[part="field-select"]')!;
    setAndDispatch(fieldSelect, 'value', 'age', 'change');
    await el.updateComplete;
    expect(fieldSelect.value).to.equal('name');

    const operatorSelect = strRow.querySelector<LyraSelect>('[part="operator-select"]')!;
    setAndDispatch(operatorSelect, 'value', 'neq', 'change');
    await el.updateComplete;
    expect(operatorSelect.value).to.equal('eq');

    const textInput = strRow.querySelector<LyraInput>('[part="value"]')!;
    await textInput.updateComplete;
    setAndDispatch(textInput, 'value', 'Changed', 'lr-input');
    await el.updateComplete;
    expect(textInput.value).to.equal('Ada');

    const boolSelect = el.shadowRoot!.querySelector<LyraSelect>('[part="condition"][data-id="bool"] [part="value"]')!;
    setAndDispatch(boolSelect, 'value', 'false', 'change');
    await el.updateComplete;
    expect(boolSelect.value).to.equal('true');

    const enumSelect = el.shadowRoot!.querySelector<LyraSelect>('[part="condition"][data-id="enum"] [part="value"]')!;
    setAndDispatch(enumSelect, 'value', 'closed', 'change');
    await el.updateComplete;
    expect(enumSelect.value).to.equal('open');

    const dateInput = el.shadowRoot!.querySelector<LyraDateInput>('[part="condition"][data-id="date"] [part="value"]')!;
    await dateInput.updateComplete;
    setAndDispatch(dateInput, 'value', '2025-12-31', 'change');
    await el.updateComplete;
    expect(dateInput.value).to.equal('2025-01-01');
  });

  it('forgets cached value source identity when maxConditions or fixedCombinator changes', async () => {
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder fixed-combinator="and" max-conditions="1" .fields=${FIELDS}></lr-condition-builder>
    `);
    const source: ConditionBuilderValue = {
      combinator: 'or',
      conditions: [
        { id: 'c1', field: 'name', operator: 'eq', value: 'one' },
        { id: 'c2', field: 'name', operator: 'eq', value: 'two' },
      ],
    };
    el.value = source;
    await el.updateComplete;
    expect(el.value.combinator).to.equal('and');
    expect(el.value.conditions.map((c) => c.id)).to.deep.equal(['c1']);

    el.maxConditions = 2;
    el.value = source;
    await el.updateComplete;
    expect(el.value.conditions.map((c) => c.id)).to.deep.equal(['c1', 'c2']);
    expect(el.value.combinator).to.equal('and');

    el.fixedCombinator = undefined;
    el.value = source;
    await el.updateComplete;
    expect(el.value.combinator).to.equal('or');

    el.maxConditions = 2;
    el.fixedCombinator = undefined;
    el.value = source;
    expect(el.isUpdatePending).to.equal(false);
  });

  it('rescues keyboard focus when row controls disconnect, disable, or rows vanish programmatically', async () => {
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder
        .fields=${FIELDS}
        .value=${{
          combinator: 'and',
          conditions: [
            { id: 'a', field: 'name', operator: 'eq', value: 'alpha' },
            { id: 'b', field: 'name', operator: 'eq', value: 'beta' },
          ],
        }}
      ></lr-condition-builder>
    `);
    await el.updateComplete;

    const valueInput = el.shadowRoot!.querySelector<LyraInput>('[data-id="a"] [part="value"]')!;
    await valueInput.updateComplete;
    await focusByKeyboard(valueInput.shadowRoot!.querySelector<HTMLInputElement>('input')!);
    el.value = {
      combinator: 'and',
      conditions: [
        { id: 'a', field: 'name', operator: 'isEmpty' },
        { id: 'b', field: 'name', operator: 'eq', value: 'beta' },
      ],
    };
    await el.updateComplete;
    await waitUntil(() => {
      const active = el.shadowRoot!.activeElement;
      return active?.getAttribute('part') === 'operator-select' &&
        active.closest('[part="condition"]')?.getAttribute('data-id') === 'a';
    }, 'focus did not move to the surviving row operator-select');

    const opSelect = el.shadowRoot!.querySelector<LyraSelect>('[data-id="a"] [part="operator-select"]')!;
    await opSelect.updateComplete;
    await focusByKeyboard(opSelect.shadowRoot!.querySelector<HTMLElement>('[role="combobox"]')!);
    el.fields = [{ name: 'age', label: 'Age', type: 'number' }];
    await el.updateComplete;
    await waitUntil(() => {
      const active = el.shadowRoot!.activeElement;
      return active?.getAttribute('part') === 'field-select' &&
        active.closest('[part="condition"]')?.getAttribute('data-id') === 'a';
    }, 'focus did not move to field-select when operator-select became disabled');

    el.fields = FIELDS;
    el.value = {
      combinator: 'and',
      conditions: [
        { id: 'a', field: 'name', operator: 'eq', value: 'alpha' },
        { id: 'b', field: 'name', operator: 'eq', value: 'beta' },
      ],
    };
    await el.updateComplete;
    const rowBInput = el.shadowRoot!.querySelector<LyraInput>('[data-id="b"] [part="value"]')!;
    await rowBInput.updateComplete;
    await focusByKeyboard(rowBInput.shadowRoot!.querySelector<HTMLInputElement>('input')!);
    el.value = {
      combinator: 'and',
      conditions: [{ id: 'a', field: 'name', operator: 'eq', value: 'alpha' }],
    };
    await el.updateComplete;
    await waitUntil(() => {
      const active = el.shadowRoot!.activeElement;
      return active?.getAttribute('part') === 'field-select' &&
        active.closest('[part="condition"]')?.getAttribute('data-id') === 'a';
    }, 'focus did not move to surviving row field-select when focused row vanished');

    const rowAField = el.shadowRoot!.querySelector<LyraSelect>('[data-id="a"] [part="field-select"]')!;
    await rowAField.updateComplete;
    await focusByKeyboard(rowAField.shadowRoot!.querySelector<HTMLElement>('[role="combobox"]')!);
    el.value = { combinator: 'and', conditions: [] };
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.activeElement?.getAttribute('part') === 'add-button',
      'focus did not fall back to add-button when all rows vanished',
    );
  });

  it('suppresses follow-up add/remove events, announcements, and focus theft when an lr-input listener reverts value', async () => {
    const initial: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'a', field: 'name', operator: 'eq', value: 'alpha' },
        { id: 'b', field: 'name', operator: 'eq', value: 'beta' },
      ],
    };
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder .fields=${FIELDS} .value=${initial}></lr-condition-builder>
    `);
    await el.updateComplete;

    let added = 0;
    let removed = 0;
    el.addEventListener('lr-input', () => { el.value = initial; });
    el.addEventListener('lr-add-condition', () => { added += 1; });
    el.addEventListener('lr-remove-condition', () => { removed += 1; });

    const beforeAnnouncements = sinkTexts('polite').length;
    const removeButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="a"] [part="remove-button"]')!;
    await focusByKeyboard(removeButton);
    removeButton.click();
    await el.updateComplete;
    expect(removed).to.equal(0);
    expect(sinkTexts('polite').length).to.equal(beforeAnnouncements);
    expect(el.shadowRoot!.activeElement === removeButton).to.equal(true);

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!.click();
    await el.updateComplete;
    expect(added).to.equal(0);
    expect(sinkTexts('polite').length).to.equal(beforeAnnouncements);
    expect(el.value.conditions.map((c) => c.id)).to.deep.equal(['a', 'b']);
  });

  it('routes each add action to its own branch and stops at the depth limit', async () => {
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder max-depth="2" .fields=${FIELDS}></lr-condition-builder>
    `);
    const root = el.shadowRoot!;
    const start = el.value.conditions.length;
    root.querySelector<HTMLElement>('[part="add-group-button"]')!.click();
    await el.updateComplete;
    const group = root.querySelector<HTMLElement>('[part="group"]')!;
    group.querySelector<HTMLElement>('[part="add-button"]')!.click();
    await el.updateComplete;
    group.querySelector<HTMLElement>('[part="add-group-button"]')!.click();
    await el.updateComplete;
    const child = group.querySelector<HTMLElement>('[part="group"]')!;
    expect(child.querySelector('[part="add-group-button"]') === null).to.be.true;
    child.querySelector<HTMLElement>('[part="add-button"]')!.click();
    await el.updateComplete;
    expect(el.value.conditions.length).to.equal(start);
    expect(el.value.groups).to.have.length(1);
    expect(el.value.groups?.[0]?.conditions).to.have.length(2);
    expect(el.value.groups?.[0]?.groups?.[0]?.conditions).to.have.length(2);
  });

  it('supports bounded nested condition groups while preserving flat value compatibility and accessibility', async () => {
    const flat = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder
        .fields=${FIELDS}
        .value=${{
          combinator: 'and',
          conditions: [{ id: 'f1', field: 'name', operator: 'eq', value: 'Ada' }],
        }}
      ></lr-condition-builder>
    `);
    expect(flat.maxDepth).to.equal(0);
    expect(flat.shadowRoot!.querySelector('[part="add-group-button"]') === null).to.equal(true);
    expect('groups' in flat.value).to.equal(false);

    const nestedValue: ConditionBuilderValue = {
      combinator: 'or',
      conditions: [],
      groups: [
        {
          id: 'g1',
          combinator: 'and',
          conditions: [
            { id: 'c1', field: 'name', operator: 'eq', value: 'Ada' },
            { id: 'c2', field: 'age', operator: 'gt', value: 20 },
          ],
        },
        {
          id: 'g2',
          combinator: 'and',
          conditions: [
            { id: 'c3', field: 'name', operator: 'contains', value: 'Grace' },
            { id: 'c4', field: 'age', operator: 'lt', value: 90 },
          ],
        },
      ],
    };
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder
        max-depth="3"
        .fields=${FIELDS}
        .value=${nestedValue}
        .strings=${{
          queryBuilderAddGroup: 'Add clause group',
          queryBuilderRemoveGroup: 'Delete clause group',
          queryBuilderGroupLabel: 'Clause group',
        }}
      ></lr-condition-builder>
    `);
    await el.updateComplete;

    expect(el.maxDepth).to.equal(3);
    expect(el.value.combinator).to.equal('or');
    expect(el.value.groups?.length).to.equal(2);
    expect(el.value.groups?.[0]?.conditions.length).to.equal(2);
    expect(el.value.groups?.[1]?.conditions.length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelector('[part="add-group-button"]')?.textContent?.trim()).to.equal('Add clause group');
    expect(el.shadowRoot!.querySelector('[part="remove-group-button"]')?.getAttribute('aria-label')).to.equal('Delete clause group');
    await expect(el).to.be.accessible();

    // Add a condition inside an existing group and add a nested subgroup.
    el.addCondition('g1');
    await el.updateComplete;
    expect(el.value.groups?.[0]?.conditions.length).to.equal(3);

    el.addGroup('g1');
    await el.updateComplete;
    const childGroup = el.value.groups?.[0]?.groups?.[0];
    expect(childGroup !== undefined).to.equal(true);
    expect(el.value.groups?.[0]?.groups?.length).to.equal(1);

    // Validation traverses nested groups.
    el.value = {
      ...el.value,
      groups: (el.value.groups ?? []).map((group) =>
        group.id === 'g1'
          ? {
              ...group,
              groups: (group.groups ?? []).map((sub) =>
                sub.id === childGroup!.id
                  ? {
                      ...sub,
                      conditions: [...sub.conditions, { id: 'bad-nested', field: 'missing_field', operator: 'eq', value: 'x' }],
                    }
                  : sub,
              ),
            }
          : group,
      ),
    };
    await el.updateComplete;
    expect(el.validationIssues.some((issue) => issue.conditionId === 'bad-nested')).to.equal(true);
    expect(el.reportValidity()).to.equal(false);

    // Removing a group drops it and keeps focus inside the builder.
    const removeGroupBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-group-id="g2"] > [part="group-header"] [part="remove-group-button"]')!;
    await focusByKeyboard(removeGroupBtn);
    removeGroupBtn.click();
    await el.updateComplete;
    expect(el.value.groups?.map((g) => g.id)).to.deep.equal(['g1']);

    // Depth clamping: max-depth="0" disables nested groups and flattens/omits groups cleanly.
    el.maxDepth = 0;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="add-group-button"]').length).to.equal(0);
    el.addGroup();
    await el.updateComplete;
    expect('groups' in el.value).to.equal(false);

    // Max bound is capped at 6.
    el.maxDepth = 99;
    expect(el.maxDepth).to.equal(6);
  });

  for (const { locale, strings, expected } of [
    {
      locale: 'de',
      strings: {},
      expected: ['Gruppe hinzufügen', 'Bedingungsgruppe', 'Gruppe entfernen', 'Gruppe hinzugefügt', 'Gruppe entfernt'],
    },
    {
      locale: 'cy',
      strings: {},
      expected: ['Add group', 'Condition group', 'Remove group', 'Group added', 'Group removed'],
    },
    {
      locale: 'de',
      strings: {
        queryBuilderAddGroup: '<add>',
        queryBuilderGroupLabel: '<label>',
        queryBuilderRemoveGroup: '<remove>',
        queryBuilderGroupAdded: '<added>',
        queryBuilderGroupRemoved: '<removed>',
      },
      expected: ['<add>', '<label>', '<remove>', '<added>', '<removed>'],
    },
  ]) {
    it(`takes every nested-group message from ${expected[0]} for locale ${locale}`, async () => {
      // An unregistered locale warns once in development; that warning is expected here.
      const originalWarn = console.warn;
      if (locale === 'cy') console.warn = () => {};
      try {
        const el = await fixture<LyraConditionBuilder>(html`
          <lr-condition-builder locale=${locale} max-depth="1" .fields=${FIELDS} .strings=${strings}></lr-condition-builder>
        `);
        el.addGroup();
        await el.updateComplete;
        const root = el.shadowRoot!;
        await waitUntil(() => sinkTexts().includes(expected[3]!), 'the added group was not announced');
        const group = root.querySelector('[part="group"]')!;
        expect(root.querySelector('[part="add-group-button"]')?.textContent?.trim()).to.equal(expected[0]);
        expect(group.getAttribute('aria-label')).to.equal(expected[1]);
        expect(root.querySelector('[part="remove-group-button"]')?.getAttribute('aria-label')).to.equal(expected[2]);
        el.removeGroup(el.value.groups![0]!.id);
        await waitUntil(() => sinkTexts().includes(expected[4]!), 'the removed group was not announced');
      } finally {
        console.warn = originalWarn;
      }
    });
  }

  it('defaults maxDepth to 0 without rendering Add group or warning under a non-English locale', async () => {
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };
    try {
      const el = await fixture<LyraConditionBuilder>(html`
        <lr-condition-builder
          lang="de"
          .fields=${FIELDS}
          .value=${{
            combinator: 'and',
            conditions: [{ id: 'f1', field: 'name', operator: 'eq', value: 'Ada' }],
          }}
        ></lr-condition-builder>
      `);
      await el.updateComplete;
      expect(el.maxDepth).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="add-group-button"]') === null).to.equal(true);
      expect(warnings).to.deep.equal([]);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('keeps nested group borders visible under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraConditionBuilder>(html`
        <lr-condition-builder
          max-depth="3"
          .fields=${FIELDS}
          .value=${{
            combinator: 'or',
            conditions: [],
            groups: [
              {
                id: 'g1',
                combinator: 'and',
                conditions: [{ id: 'c1', field: 'name', operator: 'eq', value: 'Ada' }],
              },
            ],
          }}
        ></lr-condition-builder>
      `);
      await el.updateComplete;
      const group = el.shadowRoot!.querySelector<HTMLElement>('[part="group"]')!;
      expect(getComputedStyle(group).borderTopStyle).to.equal('solid');
      expect(Number.parseFloat(getComputedStyle(group).borderTopWidth)).to.be.greaterThan(0);
    } finally {
      await setForcedColors('none');
    }
  });
});
