import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../../translations/de/data.js';
import '../../../translations/de/forms.js';
import '../../../translations/de/shared.js';
import '../../lr-condition-builder.js';
import type { LyraConditionBuilder, ConditionBuilderField, ConditionBuilderValue } from '../../lr-condition-builder.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraCombobox } from '../../forms/combobox/combobox.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import type { LyraDateInput } from '../../forms/date-picker/date-input.class.js';

type CssEscapeHost = { escape?: (identifier: string) => string };

function createRealmFrame(): {
  iframe: HTMLIFrameElement;
  frameDocument: Document;
  frameWindow: Window;
} {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error('Could not create an iframe realm for the condition-builder test.');
  }
  return { iframe, frameDocument, frameWindow };
}

function replaceCssEscape(
  target: CssEscapeHost,
  replacement: CssEscapeHost['escape'],
): () => void {
  const previous = Object.getOwnPropertyDescriptor(target, 'escape');
  Object.defineProperty(target, 'escape', {
    configurable: true,
    writable: true,
    value: replacement,
  });
  return () => {
    if (previous) Object.defineProperty(target, 'escape', previous);
    else Reflect.deleteProperty(target, 'escape');
  };
}

const FIELDS: ConditionBuilderField[] = [
  { name: 'name', label: 'Name', type: 'string', placeholder: 'e.g. Acme' },
  { name: 'age', label: 'Age', type: 'number' },
  { name: 'active', label: 'Active', type: 'boolean' },
  { name: 'createdAt', label: 'Created', type: 'date' },
  {
    name: 'status',
    label: 'Status',
    type: 'enum',
    options: [
      { value: 'open', label: 'Open' },
      { value: 'closed', label: 'Closed' },
    ],
  },
];

function conditionRow(el: LyraConditionBuilder, index: number): HTMLElement {
  return el.shadowRoot!.querySelectorAll('[part="condition"]')[index] as HTMLElement;
}

function setAndDispatch(target: HTMLElement, prop: string, value: unknown, eventName: string): void {
  (target as unknown as Record<string, unknown>)[prop] = value;
  target.dispatchEvent(new Event(eventName, { bubbles: true, composed: true }));
}

describe('lr-condition-builder v9 contract', () => {
  it('does not retain the removed lr-query-builder registration alias', () => {
    expect(typeof customElements.get('lr-condition-builder')).to.equal('function');
    expect(customElements.get('lr-query-builder')).to.be.undefined;
  });

  it('renders no conditions and no Add button when there are no fields', async () => {
    const el = (await fixture(html`<lr-condition-builder></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.include('No fields available.');
    expect((el.shadowRoot!.querySelector('[part="add-button"]')) == null).to.be.true;

    let emitted = false;
    el.addEventListener('lr-add-condition', () => (emitted = true));
    el.addCondition();
    expect(el.value.conditions).to.have.length(0);
    expect(emitted).to.equal(false);
  });

  it('renders an empty-conditions message and an Add button when fields exist but value has no conditions', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.include('No conditions yet.');
    expect(el.shadowRoot!.querySelector('[part="add-button"]')).to.exist;
  });

  it('addCondition() seeds the first available field and emits frozen snapshots', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const addPromise = oneEvent(el, 'lr-add-condition');
    const inputPromise = oneEvent(el, 'lr-input');
    el.addCondition();
    const addEvent = await addPromise;
    const inputEvent = await inputPromise;
    expect(el.value.conditions.length).to.equal(1);
    expect(addEvent.detail.condition.field).to.equal('name');
    expect(addEvent.detail.condition.operator).to.equal('');
    expect(inputEvent.detail.value.conditions.length).to.equal(1);
    expect(Object.isFrozen(addEvent.detail)).to.equal(true);
    expect(Object.isFrozen(addEvent.detail.condition)).to.equal(true);
    expect(Object.isFrozen(inputEvent.detail)).to.equal(true);
    expect(Object.isFrozen(inputEvent.detail.value)).to.equal(true);
    expect(Object.isFrozen(inputEvent.detail.value.conditions)).to.equal(true);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="condition"]').length).to.equal(1);
  });

  it('clicking the Add button appends a row', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="add-button"]') as HTMLElement;
    setTimeout(() => button.click());
    const ev = await oneEvent(el, 'lr-add-condition');
    expect(ev.detail.condition).to.exist;
  });

  it('renders one row per condition, field/operator selects reflecting current value', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'acme' },
        { id: 'c2', field: 'age', operator: 'gt', value: 21 },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const rows = el.shadowRoot!.querySelectorAll('[part="condition"]');
    expect(rows.length).to.equal(2);
    expect(el.shadowRoot!.querySelector('[part="conditions"]')!.getAttribute('role')).to.equal('list');
    expect(rows[0]!.getAttribute('role')).to.equal('listitem');
    expect(rows[1]!.getAttribute('role')).to.equal('listitem');
    const row0FieldSelect = rows[0]!.querySelector('[part="field-select"]') as LyraSelect;
    const row0OperatorSelect = rows[0]!.querySelector('[part="operator-select"]') as LyraSelect;
    expect(row0FieldSelect.value).to.equal('name');
    expect(row0OperatorSelect.value).to.equal('contains');
    const row0Value = rows[0]!.querySelector('[part="value"]') as LyraInput;
    expect(row0Value.tagName.toLowerCase()).to.equal('lr-input');
    expect(row0Value.value).to.equal('acme');
  });

  it('ignores revoked field and condition collections and keeps valid neighboring records', async () => {
    const el = await fixture<LyraConditionBuilder>(html`<lr-condition-builder></lr-condition-builder>`);
    const fields = Proxy.revocable<ConditionBuilderField[]>([], {});
    const conditions = Proxy.revocable<ConditionBuilderValue['conditions']>([], {});
    const field = Proxy.revocable<ConditionBuilderField>({ name: 'revoked', type: 'number' }, {});
    fields.revoke();
    conditions.revoke();
    field.revoke();

    el.fields = fields.proxy;
    el.value = { combinator: 'and', conditions: conditions.proxy };
    await el.updateComplete;
    expect(el.fields).to.have.length(0);
    expect(el.value.conditions).to.have.length(0);

    el.fields = [field.proxy, { name: 'valid', type: 'string' }];
    await el.updateComplete;
    expect(el.fields.map(entry => entry.name)).to.deep.equal(['valid']);
  });

  it('clone-owns bounded structured inputs, drops duplicate identities, and rejects hostile accessors', async () => {
    const fields: ConditionBuilderField[] = [
      { name: '', type: 'string' },
      { name: '   ', type: 'string' },
      { name: 'blank-options', type: 'enum', options: [{ value: '' }, { value: '   ' }] },
      { name: 'name', type: 'string', options: [{ value: 'a', label: 'A' }] },
      { name: 'name', type: 'number' },
    ];
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: '', field: 'name', operator: 'eq', value: 'missing' },
        { id: '   ', field: 'name', operator: 'eq', value: 'blank' },
        { id: 'same', field: 'name', operator: 'eq', value: 'first' },
        { id: 'same', field: 'name', operator: 'eq', value: 'second' },
      ],
    };
    const hostile = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(hostile, 'id', { get: () => { throw new Error('must not run'); } });
    (value.conditions as unknown as unknown[]).push(hostile);
    const el = (await fixture(html`<lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;

    (fields[3] as { name: string }).name = 'mutated';
    (value.conditions[2] as { field: string }).field = 'mutated';
    expect(el.fields.map((field) => field.name)).to.deep.equal(['blank-options', 'name']);
    expect(el.fields[0]!.options).to.deep.equal(undefined);
    expect(el.fields[1]!.name).to.equal('name');
    expect(el.value.conditions).to.have.length(1);
    expect(el.value.conditions[0]!.field).to.equal('name');
    expect(Object.isFrozen(el.fields)).to.equal(true);
    expect(Object.isFrozen(el.fields[0]!)).to.equal(true);
    expect(Object.isFrozen(el.value.conditions[0]!)).to.equal(true);
  });

  it('renders the correct value control per field type', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c-string', field: 'name', operator: 'eq', value: 'a' },
        { id: 'c-number', field: 'age', operator: 'eq', value: 1 },
        { id: 'c-boolean', field: 'active', operator: 'eq', value: true },
        { id: 'c-date', field: 'createdAt', operator: 'eq', value: '2026-01-01' },
        { id: 'c-enum', field: 'status', operator: 'eq', value: 'open' },
        { id: 'c-enum-multi', field: 'status', operator: 'in', value: ['open'] },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const rows = el.shadowRoot!.querySelectorAll('[part="condition"]');
    const tag = (i: number) => rows[i]!.querySelector('[part="value"]')!.tagName.toLowerCase();
    expect(tag(0)).to.equal('lr-input'); // string
    expect((rows[0]!.querySelector('[part="value"]') as LyraInput).type).to.equal('text');
    expect(tag(1)).to.equal('lr-number-input'); // number
    expect((rows[1]!.querySelector('[part="value"]') as LyraInput).type).to.equal('number');
    el.strings = { numberInputIncrease: 'Raise value', fieldRequired: 'Supply value' };
    await el.updateComplete;
    for (const field of el.shadowRoot!.querySelectorAll<LyraInput>('[part="value"]')) {
      expect(field.strings.fieldRequired).to.equal('Supply value');
    }
    expect(tag(2)).to.equal('lr-select'); // boolean
    expect(tag(3)).to.equal('lr-date-input'); // date
    expect((rows[3]!.querySelector('[part="value"]') as LyraDateInput).value).to.equal('2026-01-01');
    expect(tag(4)).to.equal('lr-select'); // enum, eq
    expect(tag(5)).to.equal('lr-combobox'); // enum, in
    expect((rows[5]!.querySelector('[part="value"]') as LyraCombobox).multiple).to.be.true;
  });

  it('forwards date and numeric field constraints to the composed value controls', async () => {
    const fields: ConditionBuilderField[] = [
      { name: 'age', type: 'number', min: 18, max: 65, step: 0.5 },
      { name: 'createdAt', type: 'date', min: '2026-01-01', max: '2026-12-31' },
    ];
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'number', field: 'age', operator: 'gte', value: 21 },
        { id: 'date', field: 'createdAt', operator: 'gte', value: '2026-06-01' },
      ],
    };
    const el = (await fixture(html`
      <lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>
    `)) as LyraConditionBuilder;
    await el.updateComplete;

    const numberInput = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    expect(numberInput.min).to.equal(18);
    expect(numberInput.max).to.equal(65);
    expect(numberInput.step).to.equal(0.5);
    const dateInput = conditionRow(el, 1).querySelector('[part="value"]') as LyraDateInput;
    expect(dateInput.min).to.equal('2026-01-01');
    expect(dateInput.max).to.equal('2026-12-31');
  });

  it('omits non-finite numeric constraints and clone-owns the retained field metadata', async () => {
    const fields: ConditionBuilderField[] = [
      {
        name: 'age',
        type: 'number',
        min: Number.NEGATIVE_INFINITY,
        max: 100,
        step: Number.POSITIVE_INFINITY,
      },
    ];
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'number', field: 'age', operator: 'eq', value: 21 }],
    };
    const el = (await fixture(html`
      <lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>
    `)) as LyraConditionBuilder;
    (fields[0] as { max: number }).max = 200;
    await el.updateComplete;

    expect(el.fields[0]!.min).to.be.undefined;
    expect(el.fields[0]!.max).to.equal(100);
    expect(el.fields[0]!.step).to.be.undefined;
    const numberInput = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    expect(numberInput.min).to.be.undefined;
    expect(numberInput.max).to.equal(100);
    expect(numberInput.step).to.be.undefined;
  });

  it('leaves composed controls unconstrained when the new field metadata is unset', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'number', field: 'age', operator: 'eq', value: 21 },
        { id: 'date', field: 'createdAt', operator: 'eq', value: '2026-06-01' },
      ],
    };
    const el = (await fixture(html`
      <lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>
    `)) as LyraConditionBuilder;
    await el.updateComplete;

    const numberInput = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    expect(numberInput.min).to.be.undefined;
    expect(numberInput.max).to.be.undefined;
    expect(numberInput.step).to.be.undefined;
    const dateInput = conditionRow(el, 1).querySelector('[part="value"]') as LyraDateInput;
    expect(dateInput.min).to.equal('');
    expect(dateInput.max).to.equal('');
  });

  it('renders no value control (a placeholder) for a unary operator', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'isEmpty' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const valueEl = el.shadowRoot!.querySelector('[part="condition"] [part="value"]')!;
    expect(valueEl.tagName.toLowerCase()).to.equal('span');
  });

  it('renders a placeholder value control for an incomplete row (no field/operator chosen yet)', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: '', operator: '' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const row = conditionRow(el, 0);
    expect((row.querySelector('[part="operator-select"]') as LyraSelect).disabled).to.be.true;
    expect(row.querySelector('[part="value"]')!.tagName.toLowerCase()).to.equal('span');
  });

  it('offers only the field-declared operator set when a field overrides it', async () => {
    const fields: ConditionBuilderField[] = [{ name: 'notes', label: 'Notes', type: 'string', operators: ['contains'] }];
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'notes', operator: 'contains' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const opSelect = conditionRow(el, 0).querySelector('[part="operator-select"]') as LyraSelect;
    const options = [...opSelect.querySelectorAll('lr-option')].map((o) => o.getAttribute('value'));
    expect(options).to.deep.equal(['contains']);
  });

  it('changing the field select resets operator and value, and emits lr-input', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'acme' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const fieldSelect = conditionRow(el, 0).querySelector('[part="field-select"]') as LyraSelect;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(fieldSelect, 'value', 'age', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].field).to.equal('age');
    expect(ev.detail.value.conditions[0].operator).to.equal('');
    expect(ev.detail.value.conditions[0].value).to.be.undefined;
  });

  it('changing one row field resets only that row', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'acme' },
        { id: 'c2', field: 'name', operator: 'eq', value: 'beta' },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const fieldSelect = conditionRow(el, 1).querySelector('[part="field-select"]') as LyraSelect;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(fieldSelect, 'value', 'age', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0]).to.deep.equal({ id: 'c1', field: 'name', operator: 'contains', value: 'acme' });
    expect(ev.detail.value.conditions[1].field).to.equal('age');
    expect(ev.detail.value.conditions[1].operator).to.equal('');
    expect(ev.detail.value.conditions[1].value).to.be.undefined;
  });

  it('changing the operator to a unary operator clears the value', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'acme' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const opSelect = conditionRow(el, 0).querySelector('[part="operator-select"]') as LyraSelect;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(opSelect, 'value', 'isEmpty', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].operator).to.equal('isEmpty');
    expect(ev.detail.value.conditions[0].value).to.be.undefined;
  });

  it('changing the operator to a multi operator resets the value to an empty array', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'status', operator: 'eq', value: 'open' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const opSelect = conditionRow(el, 0).querySelector('[part="operator-select"]') as LyraSelect;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(opSelect, 'value', 'in', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].operator).to.equal('in');
    expect(ev.detail.value.conditions[0].value).to.deep.equal([]);
  });

  it('editing a text value control updates the condition value live and emits lr-input', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: '' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const input = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(input, 'value', 'acme', 'lr-input');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.equal('acme');
  });

  it('emits exactly one aggregate lr-input for one real nested text keystroke', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: '' }],
    };
    const parent = await fixture(
      html`<div><lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder></div>`,
    );
    const el = parent.querySelector('lr-condition-builder') as LyraConditionBuilder;
    await el.updateComplete;
    const input = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    const native = input.shadowRoot!.querySelector('input') as HTMLInputElement;
    const details: unknown[] = [];
    parent.addEventListener('lr-input', (event) => details.push((event as CustomEvent).detail));

    native.value = 'beta';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(details.length).to.equal(1);
    expect(details[0]).to.deep.equal({ value: el.value });
  });

  it('editing a number value control parses to a number, and an emptied field becomes undefined', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'age', operator: 'eq', value: 5 }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const input = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    let promise = oneEvent(el, 'lr-input');
    setAndDispatch(input, 'value', '42', 'lr-input');
    let ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.equal(42);
    promise = oneEvent(el, 'lr-input');
    setAndDispatch(input, 'value', '', 'lr-input');
    ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.be.undefined;
  });

  it('preserves an unfinished localized number across condition updates', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'age', operator: 'eq', value: 5 }] };
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder locale="de" .fields=${FIELDS} .value=${value}></lr-condition-builder>
    `);
    const field = conditionRow(el, 0).querySelector<LyraInput>('[part="value"]')!;
    await field.updateComplete;
    const input = field.shadowRoot!.querySelector('input')!;
    input.value = '2,';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    await field.updateComplete;
    expect(el.value.conditions[0]!.value).to.equal(2);
    expect(input.value).to.equal('2,');
  });

  it('preserves non-finite controlled number conditions while reporting their invalid value type', async () => {
    const el = (await fixture(html`
      <lr-condition-builder
        .fields=${FIELDS}
        .value=${{
          combinator: 'and',
          conditions: [
            { id: 'positive', field: 'age', operator: 'eq', value: Number.POSITIVE_INFINITY },
            { id: 'negative', field: 'age', operator: 'eq', value: Number.NEGATIVE_INFINITY },
            { id: 'nan', field: 'age', operator: 'eq', value: Number.NaN },
          ],
        }}
      ></lr-condition-builder>
    `)) as LyraConditionBuilder;
    await el.updateComplete;
    expect(el.value.conditions.map((condition) => condition.value)).to.deep.equal([
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NaN,
    ]);
    expect(el.validationIssues).to.deep.equal([
      { conditionId: 'positive', code: 'value-type' },
      { conditionId: 'negative', code: 'value-type' },
      { conditionId: 'nan', code: 'value-type' },
    ]);

    const late = document.createElement('lr-condition-builder') as LyraConditionBuilder;
    late.value = {
      combinator: 'and',
      conditions: [{ id: 'late', field: 'age', operator: 'eq', value: Number.POSITIVE_INFINITY }],
    };
    const persistedSnapshot = late.value;
    late.fields = FIELDS;
    expect(late.value, 'late field metadata does not replace the controlled snapshot').to.equal(persistedSnapshot);
    expect(
      late.value.conditions[0]?.value,
      'late field metadata validates without rewriting the controlled model',
    ).to.equal(Number.POSITIVE_INFINITY);
    expect(late.validationIssues).to.deep.equal([{ conditionId: 'late', code: 'value-type' }]);
  });

  it('preserves incompatible controlled operator/value shapes and reports field, operator, arity, and type issues', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'operator', field: 'active', operator: 'contains', value: 'yes' },
        { id: 'multi-scalar', field: 'status', operator: 'in', value: 'open' },
        { id: 'unary-value', field: 'name', operator: 'isEmpty', value: 'legacy' },
        { id: 'scalar-array', field: 'age', operator: 'eq', value: ['21'] },
        { id: 'boolean-string', field: 'active', operator: 'eq', value: 'true' },
        { id: 'missing-field', field: 'retired', operator: 'eq', value: 'yes' },
        { id: 'valid', field: 'status', operator: 'in', value: ['open'] },
      ],
    };
    const el = (await fixture(html`
      <lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>
    `)) as LyraConditionBuilder;
    await el.updateComplete;

    expect(el.value).to.deep.equal(value);
    expect(el.validationIssues).to.deep.equal([
      { conditionId: 'operator', code: 'operator-not-allowed' },
      { conditionId: 'multi-scalar', code: 'operator-arity' },
      { conditionId: 'unary-value', code: 'operator-arity' },
      { conditionId: 'scalar-array', code: 'operator-arity' },
      { conditionId: 'boolean-string', code: 'value-type' },
      { conditionId: 'missing-field', code: 'field-unavailable' },
    ]);
    expect(Object.isFrozen(el.validationIssues)).to.equal(true);
    expect(Object.isFrozen(el.validationIssues[0])).to.equal(true);
    expect(el.invalidConditionIds).to.deep.equal([
      'operator',
      'multi-scalar',
      'unary-value',
      'scalar-array',
      'boolean-string',
      'missing-field',
    ]);
    expect(Object.isFrozen(el.invalidConditionIds)).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-invalid')).to.equal('true');
    // A listitem row is not a widget; the failing control owns the invalid state.
    expect(conditionRow(el, 0).hasAttribute('aria-invalid')).to.equal(false);
    expect(conditionRow(el, 0).getAttribute('data-validation-code')).to.equal('operator-not-allowed');
    expect(conditionRow(el, 0).querySelector('[part="operator-select"]')!.getAttribute('error-text')).to.be.a('string').and.not.equal('');
    expect(conditionRow(el, 6).hasAttribute('aria-invalid')).to.equal(false);

    expect(el.reportValidity()).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('operator-select');
    await expect(el).to.be.accessible();
  });

  it('selecting a boolean value control coerces to a real boolean', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'active', operator: 'eq' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const select = conditionRow(el, 0).querySelector('[part="value"]') as LyraSelect;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(select, 'value', 'false', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.equal(false);
  });

  it('removeCondition() removes the row and emits lr-remove-condition and lr-input', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'a' },
        { id: 'c2', field: 'age', operator: 'eq', value: 1 },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const removePromise = oneEvent(el, 'lr-remove-condition');
    const inputPromise = oneEvent(el, 'lr-input');
    el.removeCondition('c1');
    const removeEvent = await removePromise;
    const inputEvent = await inputPromise;
    expect(removeEvent.detail.conditionId).to.equal('c1');
    expect(inputEvent.detail.value.conditions.map((c: { id: string }) => c.id)).to.deep.equal(['c2']);
  });

  it('clicking a row remove-button removes that row and moves focus to the Add button', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const removeButton = conditionRow(el, 0).querySelector('[part="remove-button"]') as HTMLElement & { focus(): void };
    removeButton.focus();
    expect((el.shadowRoot!.activeElement) === (removeButton)).to.equal(true);
    setTimeout(() => removeButton.click());
    await oneEvent(el, 'lr-remove-condition');
    await el.updateComplete;
    expect(el.value.conditions.length).to.equal(0);
    expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="add-button"]'))).to.equal(true);
  });

  it('uses the adopted owner realm CSS escape for public removal of a focused special-id row', async () => {
    const specialId = 'target\"] [data-id=\"decoy';
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: specialId, field: 'name', operator: 'contains', value: 'special' },
        { id: 'decoy', field: 'name', operator: 'contains', value: 'decoy' },
      ],
    };
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`,
    )) as LyraConditionBuilder;
    el.remove();
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;

    const specialRow = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="condition"]')).find(
      (row) => row.dataset['id'] === specialId,
    )!;
    (specialRow.querySelector('[part="remove-button"]') as HTMLElement).focus();
    const ownerEscape = frameWindow.CSS.escape.bind(frameWindow.CSS);
    let ownerCalls = 0;
    const restoreOwner = replaceCssEscape(frameWindow.CSS, (identifier) => {
      ownerCalls += 1;
      return ownerEscape(identifier);
    });
    const restoreAmbient = replaceCssEscape(CSS, () => 'decoy');
    try {
      el.removeCondition(specialId);
      await el.updateComplete;

      expect(ownerCalls).to.equal(1);
      expect(el.value.conditions.map((condition) => condition.id)).to.deep.equal(['decoy']);
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('add-button');
    } finally {
      restoreAmbient();
      restoreOwner();
      el.remove();
      iframe.remove();
    }
  });

  it('uses an exact condition-id scan when adopted owner CSS escape is missing or throws', async () => {
    const specialId = 'target\"] [data-id=\"decoy';
    for (const mode of ['missing', 'throwing'] as const) {
      const value: ConditionBuilderValue = {
        combinator: 'and',
        conditions: [
          { id: specialId, field: 'name', operator: 'contains', value: 'special' },
          { id: 'decoy', field: 'name', operator: 'contains', value: 'decoy' },
        ],
      };
      const { iframe, frameDocument, frameWindow } = createRealmFrame();
      const el = (await fixture(
        html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`,
      )) as LyraConditionBuilder;
      el.remove();
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;

      const specialRow = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="condition"]')).find(
        (row) => row.dataset['id'] === specialId,
      )!;
      (specialRow.querySelector('[part="remove-button"]') as HTMLElement).focus();
      let ownerCalls = 0;
      const restoreOwner = replaceCssEscape(
        frameWindow.CSS,
        mode === 'missing'
          ? undefined
          : () => {
              ownerCalls += 1;
              throw new Error('owner CSS escape unavailable');
            },
      );
      const restoreAmbient = replaceCssEscape(CSS, () => 'decoy');
      try {
        el.removeCondition(specialId);
        await el.updateComplete;

        expect(el.value.conditions.map((condition) => condition.id)).to.deep.equal(['decoy']);
        expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('add-button');
        expect(ownerCalls).to.equal(mode === 'throwing' ? 1 : 0);
      } finally {
        restoreAmbient();
        restoreOwner();
        el.remove();
        iframe.remove();
      }
    }
  });

  it('renders no combinator control with 0 or 1 conditions, and one with 2+', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="combinator"]')) == null).to.be.true;
    el.addCondition();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="combinator"]')) == null).to.be.true;
    el.addCondition();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="combinator"]')).to.exist;
  });

  it('changing the combinator control commits and emits lr-input', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'a' },
        { id: 'c2', field: 'age', operator: 'eq', value: 1 },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const combinator = el.shadowRoot!.querySelector('[part="combinator"]') as LyraSelect;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(combinator, 'value', 'or', 'change');
    const ev = await promise;
    expect(ev.detail.value.combinator).to.equal('or');
  });

  it('degrades gracefully when a condition references a field name no longer present', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'ghost', operator: 'eq', value: 'x' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const row = conditionRow(el, 0);
    expect((row) != null).to.equal(true);
    expect((row.querySelector('[part="operator-select"]') as LyraSelect).disabled).to.be.true;
    expect(row.querySelector('[part="value"]')!.tagName.toLowerCase()).to.equal('span');
  });

  it('programmatic value/fields assignment stays silent (no lr-input)', async () => {
    const el = (await fixture(html`<lr-condition-builder></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-input', () => {
      fired = true;
    });
    el.fields = FIELDS;
    el.value = { combinator: 'and', conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }] };
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it('consumes raw composed child input/change events before emitting its wrapper event', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const parent = await fixture(html`<div><lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder></div>`);
    const el = parent.querySelector('lr-condition-builder') as LyraConditionBuilder;
    await el.updateComplete;
    let rawInputs = 0;
    let rawChanges = 0;
    let wrapperInputs = 0;
    parent.addEventListener('input', () => rawInputs++);
    parent.addEventListener('change', () => rawChanges++);
    parent.addEventListener('lr-input', () => wrapperInputs++);

    const input = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    setAndDispatch(input, 'value', 'beta', 'lr-input');
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    await el.updateComplete;
    const field = conditionRow(el, 0).querySelector('[part="field-select"]') as LyraSelect;
    setAndDispatch(field, 'value', 'age', 'change');

    expect(rawInputs).to.equal(0);
    expect(rawChanges).to.equal(0);
    expect(wrapperInputs).to.equal(2);
  });

  it('consumes the raw composed click event from the add/remove condition buttons before emitting its wrapper event', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const parent = await fixture(html`<div><lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder></div>`);
    const el = parent.querySelector('lr-condition-builder') as LyraConditionBuilder;
    await el.updateComplete;
    let rawClicks = 0;
    parent.addEventListener('click', () => rawClicks++);

    const removeButton = conditionRow(el, 0).querySelector('[part="remove-button"]') as HTMLElement;
    removeButton.click();
    await el.updateComplete;
    expect(rawClicks).to.equal(0);
    expect(el.value.conditions).to.have.length(0);

    const addButton = el.shadowRoot!.querySelector('[part="add-button"]') as HTMLElement;
    addButton.click();
    await el.updateComplete;
    expect(rawClicks).to.equal(0);
    expect(el.value.conditions).to.have.length(1);
  });

  it('disabled propagates to field/operator selects, value controls, and the add/remove buttons', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }] };
    const el = (await fixture(html`<lr-condition-builder disabled .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const row = conditionRow(el, 0);
    expect((row.querySelector('[part="field-select"]') as LyraSelect).disabled).to.be.true;
    expect((row.querySelector('[part="operator-select"]') as LyraSelect).disabled).to.be.true;
    expect((row.querySelector('[part="value"]') as LyraInput).disabled).to.be.true;
    expect((row.querySelector('[part="remove-button"]') as HTMLElement).hasAttribute('disabled')).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="add-button"]') as HTMLElement).hasAttribute('disabled')).to.be.true;
  });

  it('renders the built-in English add-condition label with no locale registered', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="add-button"]')!.textContent).to.include('Add condition');
  });

  it('honors a .strings override for the add-condition label', async () => {
    const el = (await fixture(
      html`<lr-condition-builder .fields=${FIELDS} .strings=${{ queryBuilderAddCondition: 'Ajouter une condition' }}></lr-condition-builder>`,
    )) as LyraConditionBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="add-button"]')!.textContent).to.include('Ajouter une condition');
  });

  it('renders and functions the same under dir="rtl"', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'a' },
        { id: 'c2', field: 'age', operator: 'eq', value: 1 },
      ],
    };
    const el = (await fixture(
      html`<div dir="rtl"><lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder></div>`,
    )) as HTMLElement;
    const qb = el.querySelector('lr-condition-builder') as LyraConditionBuilder;
    await qb.updateComplete;
    expect(qb.shadowRoot!.querySelectorAll('[part="condition"]').length).to.equal(2);
    expect(qb.shadowRoot!.querySelector('[part="combinator"]')).to.exist;
  });

  it('stacks a condition row into a column layout below the compact allocation boundary', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }] };
    const el = (await fixture(
      html`<lr-condition-builder style="inline-size: 260px" .fields=${FIELDS} .value=${value}></lr-condition-builder>`,
    )) as LyraConditionBuilder;
    await el.updateComplete;
    const row = conditionRow(el, 0);
    expect(getComputedStyle(row).flexDirection).to.equal('column');
  });

  it('contains long field and localized operator labels on both sides of the compact boundary in LTR and RTL', async () => {
    const longFieldLabel = `Field-${'unbroken'.repeat(60)}`;
    const longOperatorLabel = `Operator-${'localized'.repeat(60)}`;
    const fields: ConditionBuilderField[] = [
      { name: 'long-field', label: longFieldLabel, type: 'string', operators: ['contains'] },
    ];
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'long-field', operator: 'contains', value: 'needle' }],
    };

    const originalRootSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = '16px';
    try {
      for (const { direction, width } of (['ltr', 'rtl'] as const).flatMap((direction) =>
        [319, 320].map((width) => ({ direction, width })),
      )) {
        const wrapper = (await fixture(html`
          <div dir=${direction} style=${`inline-size: ${width}px; max-inline-size: 100%`}>
            <lr-condition-builder
              style="inline-size: 100%"
              .fields=${fields}
              .value=${value}
              .strings=${{ queryBuilderOperatorContains: longOperatorLabel }}
            ></lr-condition-builder>
          </div>
        `)) as HTMLElement;
        const el = wrapper.querySelector('lr-condition-builder') as LyraConditionBuilder;
        await el.updateComplete;
        const row = conditionRow(el, 0);

        expect(getComputedStyle(row).flexDirection, `${direction} ${width}px`).to.equal(width < 320 ? 'column' : 'row');
        expect(wrapper.scrollWidth, `${direction} wrapper`).to.be.at.most(wrapper.clientWidth + 1);
        expect(el.scrollWidth, `${direction} host`).to.be.at.most(el.clientWidth + 1);
        expect(row.scrollWidth, `${direction} condition`).to.be.at.most(row.clientWidth + 1);
        for (const part of ['field-select', 'operator-select', 'value'] as const) {
          const control = row.querySelector(`[part="${part}"]`) as HTMLElement;
          expect(control.scrollWidth, `${direction} ${part}`).to.be.at.most(control.clientWidth + 1);
        }
      }
    } finally {
      document.documentElement.style.fontSize = originalRootSize;
    }
  });

  it('selectValue() narrows an event.target.value that widens to string[] (defensive fast-path guard)', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const fieldSelect = conditionRow(el, 0).querySelector('[part="field-select"]') as LyraSelect;
    // The field-select this component renders is always single-select; force `multiple` here purely
    // to exercise selectValue()'s defensive Array.isArray narrowing of a widened event.target.value.
    fieldSelect.multiple = true;
    let promise = oneEvent(el, 'lr-input');
    setAndDispatch(fieldSelect, 'value', ['age'], 'change');
    let ev = await promise;
    expect(ev.detail.value.conditions[0].field).to.equal('age');

    promise = oneEvent(el, 'lr-input');
    setAndDispatch(fieldSelect, 'value', [], 'change');
    ev = await promise;
    expect(ev.detail.value.conditions[0].field).to.equal('');
  });

  it('assigning null to fields/value falls back to the empty defaults instead of throwing', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;

    (el as unknown as { fields: ConditionBuilderField[] | null }).fields = null;
    await el.updateComplete;
    expect(el.fields).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.include('No fields available.');

    (el as unknown as { value: ConditionBuilderValue | null }).value = null;
    await el.updateComplete;
    expect(el.value).to.deep.equal({ combinator: 'and', conditions: [] });
  });

  it("defaultValueFor() resets to a type-appropriate default when the operator changes to a non-unary, non-multi one", async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c-name', field: 'name', operator: 'isEmpty' },
        { id: 'c-age', field: 'age', operator: 'isEmpty' },
        { id: 'c-active', field: 'active', operator: 'eq', value: true },
        { id: 'c-date', field: 'createdAt', operator: 'isEmpty' },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;

    // string field -> ''
    let opSelect = conditionRow(el, 0).querySelector('[part="operator-select"]') as LyraSelect;
    let promise = oneEvent(el, 'lr-input');
    setAndDispatch(opSelect, 'value', 'eq', 'change');
    let ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.equal('');
    await el.updateComplete;

    // number field -> undefined
    opSelect = conditionRow(el, 1).querySelector('[part="operator-select"]') as LyraSelect;
    promise = oneEvent(el, 'lr-input');
    setAndDispatch(opSelect, 'value', 'gt', 'change');
    ev = await promise;
    expect(ev.detail.value.conditions[1].value).to.be.undefined;
    await el.updateComplete;

    // boolean field -> undefined
    opSelect = conditionRow(el, 2).querySelector('[part="operator-select"]') as LyraSelect;
    promise = oneEvent(el, 'lr-input');
    setAndDispatch(opSelect, 'value', 'neq', 'change');
    ev = await promise;
    expect(ev.detail.value.conditions[2].value).to.be.undefined;
    await el.updateComplete;

    // date field -> '' (same fallback as string; neither number nor boolean)
    opSelect = conditionRow(el, 3).querySelector('[part="operator-select"]') as LyraSelect;
    promise = oneEvent(el, 'lr-input');
    setAndDispatch(opSelect, 'value', 'gte', 'change');
    ev = await promise;
    expect(ev.detail.value.conditions[3].value).to.equal('');
  });

  it('every mutating action no-ops while disabled (addCondition, removeCondition, and each per-condition setter)', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'a' },
        { id: 'c2', field: 'age', operator: 'eq', value: 1 },
      ],
    };
    const el = (await fixture(
      html`<lr-condition-builder disabled .fields=${FIELDS} .value=${value}></lr-condition-builder>`,
    )) as LyraConditionBuilder;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-input', () => {
      fired = true;
    });
    el.addEventListener('lr-add-condition', () => {
      fired = true;
    });
    el.addEventListener('lr-remove-condition', () => {
      fired = true;
    });

    el.addCondition();
    expect(el.value.conditions.length).to.equal(2);

    el.removeCondition('c1');
    expect(el.value.conditions.length).to.equal(2);

    const fieldSelect = conditionRow(el, 0).querySelector('[part="field-select"]') as LyraSelect;
    setAndDispatch(fieldSelect, 'value', 'age', 'change');
    expect(el.value.conditions[0]!.field).to.equal('name');

    const opSelect = conditionRow(el, 0).querySelector('[part="operator-select"]') as LyraSelect;
    setAndDispatch(opSelect, 'value', 'isEmpty', 'change');
    expect(el.value.conditions[0]!.operator).to.equal('contains');

    const valueInput = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    setAndDispatch(valueInput, 'value', 'zzz', 'lr-input');
    expect(el.value.conditions[0]!.value).to.equal('a');

    const combinator = el.shadowRoot!.querySelector('[part="combinator"]') as LyraSelect;
    setAndDispatch(combinator, 'value', 'or', 'change');
    expect(el.value.combinator).to.equal('and');

    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it('removeCondition() no-ops for an id that is not present', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-remove-condition', () => {
      fired = true;
    });
    el.addEventListener('lr-input', () => {
      fired = true;
    });
    el.removeCondition('does-not-exist');
    expect(el.value.conditions.length).to.equal(1);
    expect(fired).to.be.false;
  });

  it('setting the combinator to its current value no-ops (no commit, no lr-input)', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c1', field: 'name', operator: 'contains', value: 'a' },
        { id: 'c2', field: 'age', operator: 'eq', value: 1 },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const combinator = el.shadowRoot!.querySelector('[part="combinator"]') as LyraSelect;
    let fired = false;
    el.addEventListener('lr-input', () => {
      fired = true;
    });
    setAndDispatch(combinator, 'value', 'and', 'change');
    expect(el.value.combinator).to.equal('and');
    expect(fired).to.be.false;
  });

  it('conditionElement() falls back to null when shadowRoot is unavailable (defensive guard)', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const originalDescriptor = Object.getOwnPropertyDescriptor(el, 'shadowRoot');
    Object.defineProperty(el, 'shadowRoot', { configurable: true, get: () => null });
    try {
      const removePromise = oneEvent(el, 'lr-remove-condition');
      el.removeCondition('c1');
      await removePromise;
      expect(el.value.conditions.length).to.equal(0);
    } finally {
      if (originalDescriptor) Object.defineProperty(el, 'shadowRoot', originalDescriptor);
      else Reflect.deleteProperty(el, 'shadowRoot');
    }
  });

  it('removeCondition() tolerates a condition whose DOM row is already gone', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'name', operator: 'contains', value: 'a' }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    conditionRow(el, 0).remove();
    const removePromise = oneEvent(el, 'lr-remove-condition');
    el.removeCondition('c1');
    await removePromise;
    expect(el.value.conditions.length).to.equal(0);
  });

  it('renders an empty multi-select when a stored value is not an array (defensive fallback)', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'status', operator: 'in' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const combobox = conditionRow(el, 0).querySelector('[part="value"]') as LyraCombobox;
    expect(combobox.tagName.toLowerCase()).to.equal('lr-combobox');
    expect(combobox.value).to.deep.equal([]);
  });

  it('changing the multi-select (in/notIn) value control commits the new array and emits lr-input', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [{ id: 'c1', field: 'status', operator: 'in', value: ['open'] }],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const combobox = conditionRow(el, 0).querySelector('[part="value"]') as LyraCombobox;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(combobox, 'value', ['open', 'closed'], 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.deep.equal(['open', 'closed']);
  });

  it('renders no options (rather than throwing) for an enum field with no options list, in both single- and multi-select value controls', async () => {
    const fields: ConditionBuilderField[] = [{ name: 'tag', label: 'Tag', type: 'enum' }];
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c-eq', field: 'tag', operator: 'eq' },
        { id: 'c-in', field: 'tag', operator: 'in' },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const eqControl = conditionRow(el, 0).querySelector('[part="value"]') as LyraSelect;
    const inControl = conditionRow(el, 1).querySelector('[part="value"]') as LyraCombobox;
    expect(eqControl.querySelectorAll('lr-option').length).to.equal(0);
    expect(inControl.querySelectorAll('lr-option').length).to.equal(0);
  });

  it("falls back to an option's value as its label when the field omits one, in both single- and multi-select value controls", async () => {
    const fields: ConditionBuilderField[] = [
      {
        name: 'priority',
        label: 'Priority',
        type: 'enum',
        options: [{ value: 'low' }, { value: 'high', label: 'High' }],
      },
    ];
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c-eq', field: 'priority', operator: 'eq' },
        { id: 'c-in', field: 'priority', operator: 'in' },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${fields} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const eqControl = conditionRow(el, 0).querySelector('[part="value"]') as LyraSelect;
    const inControl = conditionRow(el, 1).querySelector('[part="value"]') as LyraCombobox;
    const eqOptionLabels = [...eqControl.querySelectorAll('lr-option')].map((o) => o.textContent?.trim());
    const inOptionLabels = [...inControl.querySelectorAll('lr-option')].map((o) => o.textContent?.trim());
    expect(eqOptionLabels).to.deep.equal(['low', 'High']);
    expect(inOptionLabels).to.deep.equal(['low', 'High']);
  });

  it('a date condition with no value yet renders an empty date-input, and changing it commits and emits lr-input', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'createdAt', operator: 'gte' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const dateInput = conditionRow(el, 0).querySelector('[part="value"]') as LyraDateInput;
    expect(dateInput.value).to.equal('');
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(dateInput, 'value', '2026-03-03', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.equal('2026-03-03');
  });

  it('an enum condition with no value yet renders an empty select, and changing it commits and emits lr-input', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'status', operator: 'eq' }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const select = conditionRow(el, 0).querySelector('[part="value"]') as LyraSelect;
    expect(select.value).to.equal('');
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(select, 'value', 'closed', 'change');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.equal('closed');
  });

  it('a non-numeric number-field value commits undefined rather than NaN', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'age', operator: 'eq', value: 5 }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const input = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    const promise = oneEvent(el, 'lr-input');
    setAndDispatch(input, 'value', 'not-a-number', 'lr-input');
    const ev = await promise;
    expect(ev.detail.value.conditions[0].value).to.be.undefined;
  });

  it('commits undefined for positive and negative numeric overflow strings', async () => {
    const value: ConditionBuilderValue = { combinator: 'and', conditions: [{ id: 'c1', field: 'age', operator: 'eq', value: 5 }] };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    const input = conditionRow(el, 0).querySelector('[part="value"]') as LyraInput;
    for (const raw of ['1e309', '-1e309']) {
      const promise = oneEvent(el, 'lr-input');
      setAndDispatch(input, 'value', raw, 'lr-input');
      const event = await promise;
      expect(event.detail.value.conditions[0].value, `${raw} cannot enter the query model`).to.be.undefined;
    }
  });

  it('is accessible (empty state)', async () => {
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('is accessible with populated rows spanning every field type, including a unary and a multi operator', async () => {
    const value: ConditionBuilderValue = {
      combinator: 'and',
      conditions: [
        { id: 'c-string', field: 'name', operator: 'contains', value: 'acme' },
        { id: 'c-number', field: 'age', operator: 'gt', value: 21 },
        { id: 'c-boolean', field: 'active', operator: 'eq', value: true },
        { id: 'c-date', field: 'createdAt', operator: 'gte', value: '2026-01-01' },
        { id: 'c-enum', field: 'status', operator: 'in', value: ['open'] },
        { id: 'c-unary', field: 'name', operator: 'isEmpty' },
      ],
    };
    const el = (await fixture(html`<lr-condition-builder .fields=${FIELDS} .value=${value}></lr-condition-builder>`)) as LyraConditionBuilder;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="condition"]').length).to.equal(6);
    expect(el.shadowRoot!.querySelector('[part="combinator"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-invalid')).to.equal('false');
    expect(conditionRow(el, 0).hasAttribute('aria-invalid')).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
    expect(el.reportValidity()).to.equal(true);
    await expect(el).to.be.accessible();
  });
});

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
});
