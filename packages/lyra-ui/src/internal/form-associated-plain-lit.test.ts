import { expect, fixture, html } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import { FormAssociated } from './form-associated.js';
import { tag } from './prefix.js';

/** A consumer control built on plain Lit, without this library's localization. */
class PlainField extends FormAssociated(LitElement) {
  strings?: Record<string, string>;
}
customElements.define(tag('demo-plain-field'), PlainField);

it('names a missing required value on a control built on plain Lit, in English or its own strings', async () => {
  const form = await fixture<HTMLFormElement>(html`<form></form>`);
  const mount = async (strings?: Record<string, string>): Promise<PlainField> => {
    const field = document.createElement(tag('demo-plain-field')) as PlainField;
    if (strings) field.strings = strings;
    field.required = true;
    form.append(field);
    await field.updateComplete;
    return field;
  };
  const english = await mount();
  expect(english.validity.valueMissing).to.equal(true);
  expect(english.validationMessage.length).to.be.greaterThan(0);
  const translated = await mount({ fieldRequired: 'Obligatoire' });
  expect(translated.validationMessage).to.equal('Obligatoire');
  expect(english.validationMessage).not.to.equal('Obligatoire');
  english.value = 'x';
  expect(english.validity.valid).to.equal(true);
});

it('applies a constraint derived in willUpdate without reentering the update on plain Lit', async () => {
  class Field extends PlainField {
    static override properties = { mode: {}, pattern: {} };
    declare mode: string;
    declare pattern: string;
    updates = 0;

    protected override willUpdate(changed: PropertyValues): void {
      super.willUpdate(changed);
      this.updates++;
      if (changed.has('mode')) this.pattern = this.mode;
    }
  }
  customElements.define(tag('demo-plain-constraint'), Field);
  const form = await fixture<HTMLFormElement>(html`<form></form>`);
  const field = new Field();
  form.append(field);
  await field.updateComplete;
  const before = field.updates;
  field.mode = 'x';
  await field.updateComplete;
  expect([field.pattern, field.updates - before]).to.deep.equal(['x', 1]);
});

it('relays invalid on plain Lit and lets the form suppress native validation UI', async () => {
  const form = await fixture<HTMLFormElement>(html`<form></form>`);
  const field = new PlainField();
  field.required = true;
  form.append(field);
  await field.updateComplete;

  const aliases: Event[] = [];
  const prevented: boolean[] = [];
  form.addEventListener('lr-invalid', (event) => {
    aliases.push(event);
    event.preventDefault();
  });
  field.addEventListener('invalid', (event) => prevented.push(event.defaultPrevented));

  expect(field.checkValidity()).to.equal(false);
  expect(aliases.length).to.equal(1);
  expect(aliases[0]?.composed).to.equal(true);
  expect(prevented).to.deep.equal([true]);
  expect(field.matches(':state(user-invalid)')).to.equal(false);

  expect(form.reportValidity()).to.equal(false);
  expect(aliases.length).to.equal(2);
  expect(prevented).to.deep.equal([true, true]);
  expect(field.matches(':state(user-invalid)')).to.equal(true);
});
