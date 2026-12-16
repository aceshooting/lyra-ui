import { expect, fixture, html } from '@open-wc/testing';
import { LitElement } from 'lit';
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
