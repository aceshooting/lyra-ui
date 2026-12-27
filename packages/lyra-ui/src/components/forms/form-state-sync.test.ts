import { expect, fixture, html } from '@open-wc/testing';
import '../lr-checkbox.js';
import '../lr-checkbox-group.js';
import '../lr-code-editor.js';
import '../lr-combobox.js';
import '../lr-date-input.js';
import '../lr-input.js';
import '../lr-known-date.js';
import '../lr-markdown-editor.js';
import '../lr-model-select.js';
import '../lr-otp-input.js';
import '../lr-phone-input.js';
import '../lr-radio.js';
import '../lr-radio-group.js';
import '../lr-rich-text-editor.js';
import '../lr-select.js';
import '../lr-textarea.js';
import '../lr-time-input.js';
import '../lr-time-range.js';
import '../lr-voice-picker.js';

type Control = HTMLElement & { value: string; required: boolean; updateComplete: Promise<unknown>; reportValidity(): boolean };

for (const name of ['lr-textarea', 'lr-markdown-editor', 'lr-rich-text-editor', 'lr-input']) {
  it(`${name} matches :state(blank) from its first render`, async () => {
    const el = await fixture<Control>(`<${name} label="Notes"></${name}>`);
    await el.updateComplete;
    expect(el.matches(':state(blank)')).to.equal(true);
    el.value = '<p>text</p>';
    await el.updateComplete;
    expect(el.matches(':state(blank)')).to.equal(false);
  });
}

for (const name of ['lr-textarea', 'lr-code-editor', 'lr-markdown-editor', 'lr-rich-text-editor', 'lr-input', 'lr-known-date', 'lr-date-input', 'lr-time-input',
  'lr-otp-input', 'lr-phone-input', 'lr-select', 'lr-model-select', 'lr-voice-picker']) {
  it(`${name} drops its invalid look in the same task as a form reset`, async () => {
    const form = await fixture<HTMLFormElement>(`<form><${name} label="Notes" required></${name}></form>`);
    const el = form.firstElementChild as Control;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    form.reset();
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });
}

for (const name of ['lr-textarea', 'lr-input']) {
  it(`${name} removes the reflected value with its default-value attribute`, async () => {
    const el = await fixture<Control>(`<${name} label="Notes" default-value="a"></${name}>`);
    expect(el.getAttribute('value')).to.equal('a');
    el.removeAttribute('default-value');
    expect(el.hasAttribute('value')).to.equal(false);
  });
}

it('lr-time-range publishes :state(disabled) in the same task as its fieldset', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-time-range></lr-time-range></fieldset>`);
  const el = fieldset.querySelector('lr-time-range')!;
  fieldset.disabled = true;
  expect(el.matches(':state(disabled)')).to.equal(true);
  fieldset.disabled = false;
  expect(el.matches(':state(disabled)')).to.equal(false);
});

it('lr-checkbox reads an unknown size as m', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-checkbox']>(html`<lr-checkbox size="huge">Yes</lr-checkbox>`);
  expect(el.size).to.equal('m');
});

it('lr-combobox reports no selection direction as null before its first render', () => {
  expect(document.createElement('lr-combobox').selectionDirection).to.equal(null);
});

it('a reset discards a restore that still waits for its checkboxes', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="pick" label="Pick"></lr-checkbox-group></form>`);
  const group = form.querySelector('lr-checkbox-group')!;
  const state = new FormData();
  state.append('pick', 'a');
  group.formStateRestoreCallback(state, 'restore');
  form.reset();
  group.innerHTML = '<lr-checkbox value="a">A</lr-checkbox>';
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(group.querySelector('lr-checkbox')!.checked).to.equal(false);
});

for (const name of ['lr-textarea', 'lr-code-editor', 'lr-markdown-editor', 'lr-otp-input']) {
  it(`${name} undoes an edit that arrives after readonly was set in the same task`, async () => {
    const el = await fixture<Control & { readonly: boolean }>(`<${name} label="Notes" value="1234"></${name}>`);
    await el.updateComplete;
    const native = el.shadowRoot!.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input')!;
    let events = 0;
    for (const type of ['input', 'change', 'lr-input', 'lr-change']) el.addEventListener(type, () => { events += 1; });
    el.readonly = true;
    native.value = '5678';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    native.dispatchEvent(new Event('change', { bubbles: true }));
    expect([el.value, native.value, events]).to.deep.equal(['1234', '1234', 0]);
  });
}

it('lr-radio-group ignores arrow keys in the task its fieldset was disabled', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-radio-group label="Size" value="a">
    <lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group></fieldset>`);
  const group = fieldset.querySelector('lr-radio-group')!;
  await group.updateComplete;
  fieldset.disabled = true;
  group.querySelector('lr-radio')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  expect(group.value).to.equal('a');
});
