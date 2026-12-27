import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema } from '../../lr-tool-param-form.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { basicSchema, field, assertiveSinkTexts } from '../../../../test/tool-param-form-fixtures.js';

it('emits lr-validity-change on mount with the initial validity', async () => {
  const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
  el.schema = basicSchema;
  const promise = oneEvent(el, 'lr-validity-change');
  document.body.appendChild(el);
  const ev = await promise;
  expect(ev.detail.valid).to.be.false;
  expect(ev.detail.errors).to.have.property('city');
  el.remove();
});

it('emits lr-validity-change again once the required field is filled, and not on unrelated edits', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  await el.updateComplete;

  setTimeout(() => {
    el.value = { city: 'Paris' };
  });
  const ev = await oneEvent(el, 'lr-validity-change');
  expect(ev.detail.valid).to.be.true;
  expect(ev.detail.errors).to.deep.equal({});

  let fired = false;
  el.addEventListener('lr-validity-change', () => (fired = true));
  el.value = { city: 'Paris', days: 5 };
  await el.updateComplete;
  expect(fired, 'validity did not actually change, so the event must not re-fire').to.be.false;
});

it('publishes custom, own-disabled, and fieldset-disabled validity as frozen deduplicated snapshots', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset>
      <lr-tool-param-form
        .schema=${basicSchema}
        .value=${{ city: 'Paris' }}
      ></lr-tool-param-form>
    </fieldset>
  `);
  const el = fieldset.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;
  const snapshots: CustomEvent<{ valid: boolean; errors: Record<string, string> }>[] = [];
  el.addEventListener('lr-validity-change', (event) => snapshots.push(event));

  el.setCustomValidity('Rejected by policy.');
  expect(snapshots).to.have.lengthOf(1);
  expect(snapshots[0]!.detail).to.deep.equal({
    valid: false,
    errors: { base: 'Rejected by policy.' },
  });
  expect(Object.isFrozen(snapshots[0]!.detail)).to.equal(true);
  expect(Object.isFrozen(snapshots[0]!.detail.errors)).to.equal(true);
  expect(el.errors).to.deep.equal({ base: 'Rejected by policy.' });
  expect(Object.isFrozen(el.errors)).to.equal(true);

  el.setCustomValidity('Rejected by policy.');
  expect(snapshots, 'an identical effective snapshot is deduplicated').to.have.lengthOf(1);

  el.disabled = true;
  expect(snapshots[1]!.detail).to.deep.equal({ valid: true, errors: {} });
  expect(el.willValidate).to.equal(false);
  el.disabled = false;
  expect(snapshots[2]!.detail.valid).to.equal(false);

  fieldset.disabled = true;
  await el.updateComplete;
  expect(snapshots[3]!.detail).to.deep.equal({ valid: true, errors: {} });
  expect(el.willValidate).to.equal(false);
  fieldset.disabled = false;
  await el.updateComplete;
  expect(snapshots[4]!.detail.valid).to.equal(false);
});

it('emits a cancelable lr-invalid alias and forwards its veto to the native invalid event', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  let alias: CustomEvent | undefined;
  el.addEventListener('lr-invalid', (event) => {
    alias = event;
    event.preventDefault();
  });
  const native = new Event('invalid', { cancelable: true });

  expect(el.dispatchEvent(native)).to.equal(false);
  expect(alias?.cancelable).to.equal(true);
  expect(alias?.defaultPrevented).to.equal(true);
  expect(native.defaultPrevented).to.equal(true);
});

it('clears visited fields and revealed errors when a different schema is assigned', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  el.reportValidity();
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]') !== null).to.equal(true);
  el.schema = { type: 'object', properties: { city: { type: 'string', title: 'Town' } }, required: ['city'] };
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  el.reportValidity();
  await el.updateComplete;
  el.schema = { type: 'object', properties: { city: { type: 'string', title: 'Town' } }, required: ['city'] };
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]') !== null, 'an identical rebuilt schema keeps the revealed error').to.equal(true);
});

it('does not render an inline error until the field has been visited (focusout)', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect((field(el, 'city').querySelector('[part="error"]')) === null).to.be.true;

  field(el, 'city').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]')!.textContent).to.equal('This field is required.');
});

it('joins description and touched-error ids into aria-describedby on a native control', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const cityField = field(el, 'city');
  const input = cityField.querySelector('input') as HTMLInputElement;
  expect(input.getAttribute('aria-describedby')).to.equal(`${input.id}-desc`);

  cityField.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;

  expect(input.getAttribute('aria-describedby')).to.equal(`${input.id}-desc ${input.id}-err`);
});

it('retints only an invalid native control border through its component CSS property and restores the resting border', async () => {
  const el = (await fixture(html`<lr-tool-param-form data-lr-theme-scope style="--lr-transition-fast: 0s;" .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  el.style.setProperty('--lr-tool-param-form-invalid-border-color', 'rgb(10, 20, 30)');
  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-color-border', 'rgb(40, 50, 60)');
  const city = field(el, 'city').querySelector('input') as HTMLInputElement;

  expect(getComputedStyle(city).borderColor).to.equal('rgb(40, 50, 60)');

  field(el, 'city').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(getComputedStyle(city).borderColor).to.equal('rgb(10, 20, 30)');

  city.value = 'Paris';
  city.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(getComputedStyle(city).borderColor).to.equal('rgb(40, 50, 60)');
});

it('announces newly visible validation errors once through the shared assertive light-DOM sink', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { city: { type: 'string', title: 'City' } },
    required: ['city'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(assertiveSinkTexts(), 'an untouched invalid field stays silent on mount').to.deep.equal([]);

  const cityField = field(el, 'city');
  cityField.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  const error = cityField.querySelector('[part="error"]')!;
  expect(error.getAttribute('role')).to.equal(null);
  expect(assertiveSinkTexts()).to.deep.equal(['This field is required.']);

  const input = cityField.querySelector('input') as HTMLInputElement;
  input.value = 'Paris';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  // An empty string is deliberately a present string value for this JSON-schema subset. Remove the
  // key entirely to create a second required-value transition after the valid spell.
  el.value = {};
  await el.updateComplete;
  expect(assertiveSinkTexts()).to.deep.equal(['This field is required.', 'This field is required.']);

  el.remove();
  expect(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`).length).to.equal(0);
});

it('reportValidity() reveals inline errors immediately and returns overall validity', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect((field(el, 'city').querySelector('[part="error"]')) === null).to.be.true;

  expect(el.reportValidity()).to.be.false;
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]')).to.exist;

  el.value = { city: 'Paris' };
  await el.updateComplete;
  expect(el.reportValidity()).to.be.true;
});

it('focuses the first invalid nested or native field during direct and form validation', async () => {
  const focusSchema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['fast', 'careful'] },
      city: { type: 'string' },
      confirm: { type: 'boolean' },
    },
    required: ['mode', 'city', 'confirm'],
  };
  const form = (await fixture(html`
    <form>
      <button type="button" id="sentinel">Before</button>
      <lr-tool-param-form name="args" .schema=${focusSchema}></lr-tool-param-form>
      <button type="submit">Submit</button>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const sentinel = form.querySelector('#sentinel') as HTMLButtonElement;
  const nestedSelect = field(el, 'mode').querySelector('lr-select') as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await nestedSelect.updateComplete;

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-select');
  expect(nestedSelect.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');

  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });
  sentinel.focus();
  form.requestSubmit();
  expect(submits).to.equal(0);
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-select');
  expect(nestedSelect.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');

  el.value = { mode: 'fast' };
  await el.updateComplete;
  const cityInput = field(el, 'city').querySelector('input') as HTMLInputElement;
  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.id).to.equal(cityInput.id);

  el.value = { mode: 'fast', city: 'Paris' };
  await el.updateComplete;
  const nestedBooleanSelect = field(el, 'confirm').querySelector('lr-select') as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await nestedBooleanSelect.updateComplete;
  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-select');
  expect(nestedBooleanSelect.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
});

it('treats a required boolean as property presence, so false and true are both valid values', async () => {
  const requiredBoolSchema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean' } },
    required: ['confirm'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${requiredBoolSchema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const booleanSelect = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { required: boolean };
  expect(
    booleanSelect.required,
    'the nested control announces and paints required while the outer schema validator stays authoritative',
  ).to.be.true;
  expect(booleanSelect.getAttribute('aria-required')).to.equal('true');
  expect(el.checkValidity()).to.be.false;

  el.value = { confirm: false };
  expect(el.checkValidity()).to.be.true;

  el.value = { confirm: true };
  expect(el.checkValidity()).to.be.true;

  el.schema = {
    ...requiredBoolSchema,
    properties: { confirm: { type: 'boolean', default: false } },
  };
  el.value = {};
  expect(el.effectiveValue['confirm']).to.be.false;
  expect(el.checkValidity()).to.be.true;
});

it('accepts empty strings, zero, and false when their required properties are present', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      count: { type: 'number' },
      enabled: { type: 'boolean' },
    },
    required: ['text', 'count', 'enabled'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .value=${{ text: '', count: 0, enabled: false }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;

  el.value = { text: undefined, count: 0, enabled: false };
  expect(el.errors['text']).to.equal('This field is required.');
  expect(el.checkValidity()).to.be.false;
});

it('validates every supported property type and string enum even when fields are optional', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      amount: { type: 'number' },
      count: { type: 'integer' },
      enabled: { type: 'boolean' },
      mode: { type: 'string', enum: ['fast', 'safe'] },
    },
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .value=${{ text: 1, amount: '2', count: 2.5, enabled: 'false', mode: 'unknown' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors).to.have.keys(['text', 'amount', 'count', 'enabled', 'mode']);
  expect(el.errors['text']).to.equal('Must be a string.');
  expect(el.errors['amount']).to.equal('Must be a finite number.');
  expect(el.errors['count']).to.equal('Must be a whole number.');
  expect(el.errors['enabled']).to.equal('Must be a boolean.');
  expect(el.errors['mode']).to.equal('Must be one of: fast or safe.');
  expect(el.validity.typeMismatch).to.be.true;
  expect(el.validity.stepMismatch).to.be.true;
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;

  el.value = { text: '', amount: 0, count: 2, enabled: false, mode: 'fast' };
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;

  expect(Object.isFrozen(el.value)).to.equal(true);
  expect(() => {
    (el.value as Record<string, unknown>)['enabled'] = 'no';
  }).to.throw(TypeError);
  el.value = { ...el.value, enabled: 'no' };
  expect(el.checkValidity()).to.be.false;
  expect(el.errors['enabled']).to.equal('Must be a boolean.');
});

it('localizes validation messages via .strings, leaving English default output unchanged elsewhere', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      amount: { type: 'number' },
      count: { type: 'integer' },
      enabled: { type: 'boolean' },
    },
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .value=${{ text: 1, amount: '2', count: 2.5, enabled: 'false' }}
      .strings=${{
        fieldMustBeString: 'Doit être une chaîne.',
        fieldMustBeNumber: 'Doit être un nombre fini.',
        fieldMustBeInteger: 'Doit être un nombre entier.',
        fieldMustBeBoolean: 'Doit être un booléen.',
      }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors['text']).to.equal('Doit être une chaîne.');
  expect(el.errors['amount']).to.equal('Doit être un nombre fini.');
  expect(el.errors['count']).to.equal('Doit être un nombre entier.');
  expect(el.errors['enabled']).to.equal('Doit être un booléen.');
});

it('localizes the unsupported-field-type and schema-shape messages via .strings, with interpolation', async () => {
  const weirdSchema = {
    type: 'object',
    properties: { nested: { type: 'object' } },
  } as unknown as FlatToolParamSchema;
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${weirdSchema}
      .strings=${{ unsupportedFieldType: 'Type de champ non pris en charge : "{type}".' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.errors['nested']).to.equal('Type de champ non pris en charge : "object".');
  await el.updateComplete;
  expect(field(el, 'nested').querySelector('.unsupported')!.textContent).to.equal(
    'Type de champ non pris en charge : "object".',
  );

  const flatSchema = { type: 'object', properties: [] } as unknown as FlatToolParamSchema;
  const flatEl = (await fixture(
    html`<lr-tool-param-form
      .schema=${flatSchema}
      .strings=${{ schemaPropertiesMustBeFlat: 'Les propriétés du schéma doivent être un objet plat.' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(flatEl.formError).to.equal('Les propriétés du schéma doivent être un objet plat.');
});

it('falls back to the empty schema ({ type: "object", properties: {} }) when schema is set to null', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]').length).to.equal(4);

  el.schema = null as unknown as FlatToolParamSchema;
  await el.updateComplete;
  expect(el.schema).to.deep.equal({ type: 'object', properties: {} });
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
});

it('falls back to {} when value is set to null', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema} .value=${{ city: 'Paris' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.value).to.deep.equal({ city: 'Paris' });

  el.value = null as unknown as Record<string, unknown>;
  await el.updateComplete;
  expect(el.value).to.deep.equal({});
  expect(el.errors['city']).to.equal('This field is required.');
});

it('flags a non-numeric value on an integer field as a type mismatch, not merely a step mismatch', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { count: { type: 'integer' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ count: 'not-a-number' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.errors['count']).to.equal('Must be a whole number.');
  expect(el.validity.typeMismatch).to.be.true;
  expect(el.checkValidity()).to.be.false;
});

it('surfaces a form-level required error for a key listed in required but absent from properties (a dangling reference)', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { city: { type: 'string' } },
    required: ['city', 'ghost'],
  };
  const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
  // No rendered field exists for "ghost" -- it isn't a schema property -- yet it still blocks validity.
  expect((field(el, 'ghost')) === null).to.equal(true);
  expect(el.errors['ghost']).to.equal('This field is required.');
  expect(el.checkValidity()).to.be.false;

  el.value = { city: 'Paris', ghost: 'anything' };
  expect(el.errors['ghost']).to.be.undefined;
  expect(el.checkValidity()).to.be.true;
});

it('renders and focuses a localized error for an unmet required key that has no matching property', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {},
    required: ['ghost'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .strings=${{ toolParamMissingProperty: 'Missing schema property: {key}' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.reportValidity()).to.be.false;
  await el.updateComplete;
  await Promise.resolve();

  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"][data-missing-property]');
  expect((error) != null).to.equal(true);
  expect(error!.textContent).to.equal('Missing schema property: ghost');
  expect(error!.tabIndex).to.equal(-1);
  expect((el.shadowRoot!.activeElement) === (error)).to.equal(true);
});

it('selects the plural form of own length and item limit texts by the number', async () => {
  const strings = {
    toolParamMinLength: { one: 'min {count} character', other: 'min {count} characters' },
    toolParamMaxLength: { one: 'max {count} character', other: 'max {count} characters' },
    toolParamMinItems: { one: 'min {count} option', other: 'min {count} options' },
    toolParamMaxItems: { one: 'max {count} option', other: 'max {count} options' },
  };
  const items = { type: 'string' } as const;
  for (const [limit, unit] of [[1, ''], [2, 's']] as const) {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        short: { type: 'string', minLength: limit },
        long: { type: 'string', maxLength: limit },
        few: { type: 'array', items, minItems: limit },
        many: { type: 'array', items, maxItems: limit },
      },
    };
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form
      .schema=${schema} .strings=${strings} .value=${{ short: '', long: 'abc', few: [], many: ['a', 'b', 'c'] }}
    ></lr-tool-param-form>`);
    expect({ ...el.errors }).to.deep.equal({
      short: `min ${limit} character${unit}`,
      long: `max ${limit} character${unit}`,
      few: `min ${limit} option${unit}`,
      many: `max ${limit} option${unit}`,
    });
  }
});

it('words the built-in limit messages so that they are right for a limit of one', async () => {
  const items = { type: 'string' } as const;
  const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form
    .schema=${{
      type: 'object',
      properties: {
        short: { type: 'string', minLength: 1 },
        long: { type: 'string', maxLength: 1 },
        few: { type: 'array', items, minItems: 1 },
        many: { type: 'array', items, maxItems: 1 },
      },
    } satisfies FlatToolParamSchema}
    .value=${{ short: '', long: 'ab', few: [], many: ['a', 'b'] }}
  ></lr-tool-param-form>`);
  expect({ ...el.errors }).to.deep.equal({
    short: 'Minimum number of characters: 1.',
    long: 'Maximum number of characters: 1.',
    few: 'Minimum number of selected options: 1.',
    many: 'Maximum number of selected options: 1.',
  });
});
