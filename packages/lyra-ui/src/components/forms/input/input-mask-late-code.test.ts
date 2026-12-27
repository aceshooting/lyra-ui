import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

// Its own file: the formatting code loads once per page, and these edits arrive before it has.
for (const state of ['pending', 'failed'] as const) {
  it(`parses masked text while the formatting code is ${state}`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-input name="id" label="ID"></lr-input></form>`);
    const el = form.firstElementChild as LyraInput;
    Reflect.set(el, 'loadStagedKeypad', () => state === 'pending' ? new Promise(() => {}) : Promise.resolve(undefined));
    el.mask = '999-999';
    if (state === 'failed') await el.updateComplete;
    const details: string[] = [];
    el.addEventListener('lr-input', (event) => { details.push(event.detail.value); });
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = '123-456';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(el.value).to.equal('123456');
    expect(new FormData(form).get('id')).to.equal('123456');
    expect(details).to.deep.equal(['123456']);
  });
}

it('applies parseValue before the formatting code has loaded', async () => {
  const el = await fixture<LyraInput>(html`<lr-input label="ID"></lr-input>`);
  Reflect.set(el, 'loadStagedKeypad', () => new Promise(() => {}));
  el.parseValue = (text) => text.toLowerCase();
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = 'ABC';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  expect(el.value).to.equal('abc');
});

for (const [mask, text, value] of [['ID-aaa', 'IDx', 'IDx'], ['1999', '112', '112'], ['1999', '1123', '123'], ['ID-aaa', 'ID-abc', 'abc'], ['+1 (999) 999-9999', '14155550123', '4155550123']] as const) {
  it(`takes ${text} typed into ${mask} before the formatting code for ${value}`, async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="ID"></lr-input>`);
    Reflect.set(el, 'loadStagedKeypad', () => new Promise(() => {}));
    el.mask = mask;
    const input = el.shadowRoot!.querySelector('input')!;
    for (let length = 1; length <= text.length; length += 1) {
      input.value = text.slice(0, length);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.value).to.equal(value);
  });
}

it('parses an edit once when the formatting code is missing', async () => {
  const el = await fixture<LyraInput>(html`<lr-input label="ID"></lr-input>`);
  Reflect.set(el, 'loadStagedKeypad', () => new Promise(() => {}));
  el.parseValue = (text) => text.slice(1);
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = '#42';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.value).to.equal('42');
  input.value = '#43';
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.value).to.equal('43');
});
