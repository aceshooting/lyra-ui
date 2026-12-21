import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm } from '../../lr-tool-param-form.js';
import { basicSchema, field } from '../../../../test/tool-param-form-fixtures.js';

it('formStateRestoreCallback recovers to {} on invalid persisted JSON, and restores valid JSON normally', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;

  el.formStateRestoreCallback('{not valid json', 'restore');
  await el.updateComplete;
  expect(el.value).to.deep.equal({});

  el.formStateRestoreCallback(JSON.stringify({ city: 'Rome' }), 'restore');
  await el.updateComplete;
  expect(el.value).to.deep.equal({ city: 'Rome' });
});

it('fails closed when a value key shadows toJSON such that JSON.stringify would return undefined', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  el.value = { toJSON: () => undefined } as unknown as Record<string, unknown>;
  await el.updateComplete;
  expect(el.formError).to.equal('Value must be JSON-serializable.');
  expect(el.checkValidity()).to.be.false;
});

it('handles circular and BigInt values without throwing, omits unsafe FormData, and recovers', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const circular: Record<string, unknown> = {};
  circular['self'] = circular;

  expect(() => {
    el.value = circular;
  }).not.to.throw();
  expect(el.formError).to.equal('Value must be JSON-serializable.');
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;

  expect(() => {
    el.value = { amount: 1n };
  }).not.to.throw();
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;

  expect(el.reportValidity()).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('.form-error')?.textContent).to.equal('Value must be JSON-serializable.');

  el.value = { amount: 1 };
  expect(el.formError).to.equal('');
  expect(el.checkValidity()).to.be.true;
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({ amount: 1 });
});

it('publishes serialization-only validity under base without fabricating a field-key error', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  await el.updateComplete;
  const circular: Record<string, unknown> = {};
  circular['self'] = circular;

  let changed = oneEvent(el, 'lr-validity-change');
  el.value = circular;
  let event = await changed;
  expect(event.detail.valid).to.be.false;
  expect(event.detail.errors).to.deep.equal({ base: 'Value must be JSON-serializable.' });
  expect(el.formError).to.equal('Value must be JSON-serializable.');

  changed = oneEvent(el, 'lr-validity-change');
  el.value = {};
  event = await changed;
  expect(event.detail.valid).to.be.true;
  expect(event.detail.errors).to.deep.equal({});
});

it('participates in a form: submits the resolved value as JSON under name', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema} .value=${{ city: 'Paris' }}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;
  const raw = new FormData(form).get('args') as string;
  expect(JSON.parse(raw)).to.deep.equal({ city: 'Paris', units: 'celsius', days: 3 });
});

it('synchronizes schema, value, FormData, and validity before the next render', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  el.schema = basicSchema;
  expect(el.errors).to.have.property('city');
  expect(el.checkValidity()).to.be.false;
  expect(el.reportValidity()).to.be.false;
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({
    units: 'celsius',
    days: 3,
  });

  el.value = { city: 'Paris' };
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;
  expect(form.checkValidity()).to.be.true;
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });
});

it('applies programmatic disabled state to native form APIs in the same tick', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  expect(form.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;

  el.disabled = true;
  expect(el.hasAttribute('disabled')).to.be.true;
  expect(new FormData(form).has('args')).to.be.false;
  expect(form.checkValidity()).to.be.true;

  el.disabled = false;
  expect(el.hasAttribute('disabled')).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;
  expect(form.checkValidity()).to.be.false;
});

it('submits under a programmatically assigned name in the same tick', async () => {
  const form = (await fixture(html`
    <form>
      <lr-tool-param-form
        .schema=${basicSchema}
        .value=${{ city: 'Paris' }}
      ></lr-tool-param-form>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  el.name = 'first';
  expect(el.getAttribute('name')).to.equal('first');
  expect(JSON.parse(new FormData(form).get('first') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });

  el.name = 'second';
  const renamed = new FormData(form);
  expect(renamed.has('first')).to.be.false;
  expect(JSON.parse(renamed.get('second') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });

  el.name = '';
  expect(el.hasAttribute('name')).to.be.false;
  expect(el.name).to.equal('');
  expect(new FormData(form).has('second')).to.be.false;

  el.setAttribute('name', 'from-attribute');
  expect(el.name).to.equal('from-attribute');
  expect(JSON.parse(new FormData(form).get('from-attribute') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });
  el.removeAttribute('name');
  expect(el.name).to.equal('');
  expect(new FormData(form).has('from-attribute')).to.be.false;
});

it('blocks form submission while a required field is empty', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  expect(form.reportValidity()).to.be.false;

  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  el.value = { city: 'Paris' };
  await el.updateComplete;
  expect(form.reportValidity()).to.be.true;
});

it('formResetCallback restores a cloned initial value and native form state on form.reset()', async () => {
  const initialValue = { city: 'Paris' };
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema} .value=${initialValue}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;

  initialValue.city = 'Mutated after mount';
  el.value = { city: 'Berlin' };
  el.reportValidity();
  form.reset();
  expect(el.value).to.deep.equal({ city: 'Paris' });
  expect(el.value).to.not.equal(initialValue);
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });
  expect(form.checkValidity()).to.be.true;
});

it('temporarily disables every field through a fieldset without overwriting author state', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-tool-param-form
          name="args"
          .schema=${basicSchema}
          .value=${{ city: 'Paris' }}
        ></lr-tool-param-form>
        <lr-tool-param-form
          name="always-disabled"
          disabled
          .schema=${basicSchema}
          .value=${{ city: 'London' }}
        ></lr-tool-param-form>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const explicitlyDisabled = form.querySelector('[name="always-disabled"]') as LyraToolParamForm;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;

  fieldset.disabled = true;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled, 'fieldset state must not mutate the public property').to.be.false;
  expect(el.hasAttribute('disabled')).to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect((field(el, 'city').querySelector('input') as HTMLInputElement).disabled).to.be.true;
  expect((field(el, 'units').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled).to.be.true;
  expect((field(el, 'days').querySelector('lr-number-input') as HTMLElement & { disabled: boolean }).disabled).to.be.true;
  expect(
    (field(el, 'notify').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled,
  ).to.be.true;
  expect(new FormData(form).get('args')).to.equal(null);

  fieldset.disabled = false;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect((field(el, 'city').querySelector('input') as HTMLInputElement).disabled).to.be.false;
  expect((field(el, 'units').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled).to.be.false;
  expect((field(el, 'days').querySelector('lr-number-input') as HTMLElement & { disabled: boolean }).disabled).to.be.false;
  expect(
    (field(el, 'notify').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled,
  ).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;

  expect(explicitlyDisabled.disabled, 'an explicit disabled state survives the fieldset cycle').to.be.true;
  expect(explicitlyDisabled.effectiveDisabled).to.be.true;
  expect(new FormData(form).get('always-disabled')).to.equal(null);
});
