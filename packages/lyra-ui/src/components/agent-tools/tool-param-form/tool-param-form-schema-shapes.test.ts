import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema } from '../../lr-tool-param-form.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import { basicSchema, field } from '../../../../test/tool-param-form-fixtures.js';

it('rejects non-finite numbers and schema defaults that do not match their declared type', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      amount: { type: 'number' },
      count: { type: 'integer', default: 1.5 },
    },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ amount: Infinity }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors['amount']).to.equal('Must be a finite number.');
  expect(el.errors['count']).to.equal('Must be a whole number.');

  el.value = { amount: Number.NaN, count: 2 };
  expect(el.errors['amount']).to.equal('Must be a finite number.');
  expect(el.checkValidity()).to.be.false;
});

it('supports primitive const so a must-confirm boolean is distinct from required presence', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean', const: true, title: 'Confirm' } },
    required: ['confirm'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ confirm: false }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors['confirm']).to.equal('Must equal true.');
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
  await el.updateComplete;
  const booleanSelect = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { required: boolean };
  expect(booleanSelect.required).to.be.true;
  expect(booleanSelect.getAttribute('aria-required')).to.equal('true');

  el.value = { confirm: true };
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;
});

it('renders a non-enum string const field pre-filled and readonly, with the submitted value unchanged', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { model: { type: 'string', const: 'gpt-4o', title: 'Model' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  const modelInput = field(el, 'model').querySelector('input') as HTMLInputElement;
  expect(modelInput.value).to.equal('gpt-4o');
  expect(modelInput.readOnly, 'a const-only field must render readonly, not editable').to.be.true;
  expect(modelInput.disabled, 'readonly is not the same contract as disabled -- still focusable/reachable').to.be.false;
  expect(el.effectiveValue['model']).to.equal('gpt-4o');
  expect(el.errors['model']).to.be.undefined;

  modelInput.focus();
  expect(el.shadowRoot!.activeElement === modelInput, 'a readonly control must still be reachable').to.be.true;
});

it('renders a number const field pre-filled and readonly', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { maxTokens: { type: 'integer', const: 512, title: 'Max tokens' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  const maxTokensInput = field(el, 'maxTokens').querySelector('lr-number-input') as LyraNumberInput;
  expect(maxTokensInput.value).to.equal('512');
  expect(maxTokensInput.readonly, 'a const-only field must render readonly, not editable').to.be.true;
  expect(el.effectiveValue['maxTokens']).to.equal(512);
});

it('fails closed for malformed root schemas without retaining form data', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  el.schema = { type: 'array', properties: {} } as unknown as FlatToolParamSchema;
  expect(el.formError).to.equal('Schema must describe an object.');
  expect(el.validity.customError).to.be.true;
  expect(new FormData(form).has('args')).to.be.false;

  el.schema = { type: 'object' } as unknown as FlatToolParamSchema;
  expect(el.formError).to.equal('Schema properties must be a flat object.');
  expect(new FormData(form).has('args')).to.be.false;

  el.schema = { type: 'object', properties: null } as unknown as FlatToolParamSchema;
  expect(el.formError).to.equal('Schema properties must be a flat object.');
  expect(new FormData(form).has('args')).to.be.false;
});

it('treats a null property definition as a schema error without throwing or misreporting the value', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const malformed = {
    type: 'object',
    properties: { broken: null },
  } as unknown as FlatToolParamSchema;

  expect(() => {
    el.schema = malformed;
  }).not.to.throw();
  expect(el.formError).to.equal('Schema properties must be a flat object.');
  expect(el.formError).to.not.equal('Value must be JSON-serializable.');
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]')).to.have.length(0);
  expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
});

it('bounds field and enum projections and fails oversized schemas closed with a localized message', async () => {
  const properties = Object.fromEntries(
    Array.from({ length: 101 }, (_, index) => [
      `field-${index}`,
      {
        type: 'string',
        enum: index === 0 ? Array.from({ length: 501 }, (__, option) => `option-${option}`) : undefined,
      },
    ]),
  );
  const schema = { type: 'object', properties } as FlatToolParamSchema;
  const form = (await fixture(html`
    <form>
      <lr-tool-param-form
        name="args"
        .schema=${schema}
        .strings=${{
          toolParamSchemaLimit: 'At most {fields} fields and {options} choices are supported.',
        }}
      ></lr-tool-param-form>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  expect(el.formError).to.equal('At most 100 fields and 500 choices are supported.');
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]')).to.have.length(100);
  expect(field(el, 'field-0').querySelectorAll('lr-option')).to.have.length(500);
  expect(field(el, 'field-100') === null).to.be.true;
});

it('contains enumerable getter failures without throwing from value assignment or rendering', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  const hostile = Object.defineProperty({}, 'boom', {
    enumerable: true,
    get(): never {
      throw new Error('boom');
    },
  });

  expect(() => {
    el.value = hostile;
  }).not.to.throw();
  expect(el.formError).to.equal('Value must be JSON-serializable.');
  expect(el.checkValidity()).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
});

it('renders a visible fallback note for an unsupported nested object property instead of dropping it', async () => {
  const weirdSchema = {
    type: 'object',
    properties: { nested: { type: 'object' } },
  } as unknown as FlatToolParamSchema;
  const el = (await fixture(html`<lr-tool-param-form .schema=${weirdSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(field(el, 'nested').querySelector('.unsupported')).to.exist;
  expect(el.errors['nested']).to.equal('Unsupported field type "object".');
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
});

it('gives the unsupported-type fallback an id matching its <label for>, instead of a dangling reference', async () => {
  const weirdSchema = {
    type: 'object',
    properties: { nested: { type: 'object' } },
  } as unknown as FlatToolParamSchema;
  const el = (await fixture(html`<lr-tool-param-form .schema=${weirdSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const label = field(el, 'nested').querySelector('label') as HTMLLabelElement;
  const unsupported = field(el, 'nested').querySelector('.unsupported') as HTMLElement;
  expect(unsupported.id).to.not.equal('');
  expect(label.getAttribute('for')).to.equal(unsupported.id);
});

it('flags a fractional value on an integer field as invalid, independent of required', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema} .value=${{ city: 'Paris' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;

  setTimeout(() => {
    daysInput.value = '3.5';
    daysInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.days).to.equal(3.5);
  expect(el.errors['days']).to.equal('Must be a whole number.');
  expect(el.checkValidity()).to.be.false;
  expect(el.reportValidity()).to.be.false;
});
